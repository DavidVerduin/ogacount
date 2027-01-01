import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { expenseOf, type Waiting } from '@core/application/outbox';
import type { ExpenseRecord } from '@core/application/ports';
import { isTicket } from '@core/domain/expense';
import { get, online } from '../core/api';
import { draftOf, writeDraft } from '../core/draft';
import { Queue } from '../core/queue';
import { dayOf, timeOf } from '../core/when';
import { Sheet } from './sheet';

/** Lo que aún no está en el servidor: qué es, por qué sigue aquí y qué se puede hacer. */
@Component({
  selector: 'ui-pending', imports: [Sheet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-sheet #sheet [heading]="!online() ? 'Sin conexión' : q.waiting().length ? 'Cambios por enviar' : q.count() ? 'Cambios sin guardar' : 'Todo enviado'" (closed)="q.shown.set(false)">@if (q.shown()) { <p role="status">{{ online() ? (q.count() ? 'Están guardados en este dispositivo.' : 'Todo lo que has apuntado está ya en el servidor.') : 'Puedes seguir apuntando. Se guarda en este dispositivo y se envía solo en cuanto vuelva la conexión.' }}</p>
      @if (q.refused().length) { <section><h3 class="error">No se han podido guardar</h3><ul>@for (w of q.refused(); track w.command.id) { <li><p><b>{{ w.text.head }}</b><span class="small">{{ w.text.details.join(' · ') }}</span><span class="error">{{ w.failed }}</span><span class="small muted">{{ when(w) }}</span></p>
          <div class="acts"><button class="btn" type="button" (click)="q.retry(w.command.id)">Volver a enviar</button>@if (draft(w)) { <button class="btn" type="button" (click)="fix(w)">Corregir</button> } @else if (w.command.type !== 'expense.create') { <button class="btn" type="button" (click)="go(w)">Abrir el gasto</button> }<button class="btn danger" type="button" (click)="q.drop(w.command.id)" [attr.aria-label]="'Descartar: ' + w.text.head">Descartar</button></div></li> }</ul></section> }
      @if (q.waiting().length) { <section><h3>{{ q.waiting().length === 1 ? 'Por enviar' : q.waiting().length + ' por enviar' }}</h3><ul>@for (w of q.waiting(); track w.command.id) { <li><p><b>{{ w.text.head }}</b><span class="small">{{ w.text.details.join(' · ') }}</span><span class="small muted">{{ when(w) }}</span>@if (q.closed().has(w.group)) { <span class="error">Ese grupo vuelve a pedir la contraseña</span> }</p>
          <div class="acts">@if (q.closed().has(w.group)) { <button class="btn" type="button" (click)="enter(w)">Entrar en el grupo</button> }<button class="btn ghost" type="button" (click)="q.drop(w.command.id)" [attr.aria-label]="'Descartar: ' + w.text.head">Descartar</button></div></li> }</ul></section> }
      @if (!online() || q.waiting().length) { <button class="btn primary" type="button" [disabled]="busy()" (click)="again()">{{ busy() ? 'Probando…' : online() ? 'Enviar ahora' : 'Probar la conexión' }}</button> } @else if (!q.count()) { <button class="btn primary" type="button" (click)="sheet.close()">Listo</button> } }</ui-sheet>`,
  styles: `section{display:grid;gap:.3rem} ul{list-style:none;padding:0} li{display:flex;flex-wrap:wrap;align-items:center;gap:.4rem .8rem;padding:.7rem 0} li+li{border-top:1px solid var(--line)} li p{flex:100 1 12rem;display:grid;gap:.15rem;overflow-wrap:anywhere} .acts{display:flex;flex-wrap:wrap;gap:.5rem}`,
})
export class PendingSheet {
  readonly q = inject(Queue); private readonly router = inject(Router); readonly online = online; readonly busy = signal(false); private readonly sheet = viewChild.required<Sheet>('sheet');
  constructor() { effect(() => { if (this.q.shown()) untracked(() => this.sheet().open()); }); }
  when(w: Waiting) { return `${w.place} · ${dayOf(w.at).toLowerCase()}, ${timeOf(w.at)}`; }
  /** Un gasto nuevo de un solo importe se puede volver a abrir tal como se escribió. */
  draft({ command: c, currency = 'EUR' }: Waiting) { if (c.type !== 'expense.create' || c.expense.kind === 'transfer') return null; const e = { note: '', extras: [], ...c.expense } as unknown as ExpenseRecord; return isTicket(e) ? null : draftOf(e, currency); }
  async fix(w: Waiting) { writeDraft(w.group, 'nuevo', 0, this.draft(w)); await this.q.drop(w.command.id); this.sheet().close(); await this.router.navigate(['/g', w.group]); await this.router.navigate(['/g', w.group, 'gasto', 'nuevo']); }
  /** La página del gasto lleva a donde toque si es un ticket, un pago o ya no está. */
  go(w: Waiting) { this.sheet().close(); return this.router.navigate(['/g', w.group, 'ticket', expenseOf(w.command)]); }
  enter(w: Waiting) { this.sheet().close(); return this.router.navigate(['/g', w.group]); }
  async again() { this.busy.set(true); await get('/health', 5000).catch(() => {}); await this.q.flush(); this.busy.set(false); }
}
