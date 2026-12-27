import { Directive, ElementRef, inject } from '@angular/core';

/** Al entrar en el campo, lo que se escriba sustituye a lo que había. Los navegadores quitan la selección al terminar el primer toque, y no siempre a tiempo: se repone para que se vea y, si aún falta, justo antes de la primera tecla. Ya dentro, tocar o mover el cursor sirve para corregir. */
@Directive({ selector: 'input[uiOverwrite]', host: { '(focus)': 'enter()', '(pointerdown)': 'down()', '(click)': 'show()', '(keydown)': 'key($event)', '(input)': 'fresh = false', '(blur)': 'fresh = false' } })
export class Overwrite {
  private readonly el: HTMLInputElement = inject(ElementRef).nativeElement; protected fresh = false;
  protected enter() { this.fresh = true; this.el.select(); }
  protected down() { if (document.activeElement === this.el) this.fresh = false; }
  protected show() { setTimeout(() => this.restore()); }
  protected key(e: KeyboardEvent) { if (/^(Arrow|Home|End|Page)/.test(e.key)) this.fresh = false; else this.restore(); }
  private restore() { if (this.fresh && this.el.selectionStart === this.el.selectionEnd) this.el.select(); }
}
