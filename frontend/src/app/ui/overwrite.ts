import { Directive, ElementRef, inject } from '@angular/core';

/** Al entrar en el campo, lo que se escriba sustituye a lo que había. Safari quita la selección al terminar el primer toque, y por eso se repite justo después. Ya dentro, tocar solo mueve el cursor. */
@Directive({ selector: 'input[uiOverwrite]', host: { '(focus)': 'enter()', '(click)': 'tapped()', '(input)': 'fresh = false', '(blur)': 'fresh = false' } })
export class Overwrite {
  private readonly el: HTMLInputElement = inject(ElementRef).nativeElement; protected fresh = false;
  protected enter() { this.fresh = true; this.el.select(); }
  protected tapped() { if (this.fresh) setTimeout(() => { if (this.fresh && this.el.selectionStart === this.el.selectionEnd) this.el.select(); this.fresh = false; }); }
}
