import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { disputes } from '@core/application/story';
import { Data } from '../core/data';
import { Sheet } from './sheet';

/** Al deshacer algo que otra persona cambió después: se ven los dos valores y se elige. */
@Component({
  selector: 'ui-clash', imports: [Sheet], changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ui-sheet #sheet heading="Alguien lo ha cambiado después" (closed)="data.clash.set(null)">@for (d of list(); track d.what) { <div class="one"><h3>{{ d.what }}</h3><dl><dt>Ahora</dt><dd>{{ d.now }}</dd><dt>Si lo deshaces</dt><dd>{{ d.back }}</dd></dl></div> }
    <button class="btn primary" type="button" (click)="sheet.close()">Dejarlo como está</button><button class="btn" type="button" (click)="force()">Deshacer de todos modos</button></ui-sheet>`,
  styles: `.one{border:1px solid var(--line);border-radius:14px;padding:.7rem .9rem;display:grid;gap:.3rem} dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.2rem .9rem;margin:0} dt{color:var(--muted)} dd{margin:0;font-weight:600;overflow-wrap:anywhere}`,
})
export class ClashSheet {
  readonly data = inject(Data); private readonly sheet = viewChild.required<Sheet>('sheet');
  readonly list = computed(() => { const c = this.data.clash(); return c ? disputes(c.change, c.clashes, this.data.cast(c.change.expense)) : []; });
  constructor() { effect(() => { if (this.data.clash()) untracked(() => this.sheet().open()); }); }
  force() { const c = this.data.clash()!; this.sheet().close(); void this.data.undo(c.change, true); }
}
