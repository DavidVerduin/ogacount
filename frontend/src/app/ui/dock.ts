import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

/** Barra fija al pie de la página. Dice cuánto ocupa para que los avisos salgan por encima y no la tapen. */
@Directive({ selector: '[uiDock]' })
export class Dock {
  constructor() {
    const el: HTMLElement = inject(ElementRef).nativeElement, root = document.documentElement, watch = new ResizeObserver(() => root.style.setProperty('--dock', `${Math.round(root.clientHeight - el.getBoundingClientRect().top)}px`));
    watch.observe(el); inject(DestroyRef).onDestroy(() => { watch.disconnect(); root.style.removeProperty('--dock'); });
  }
}
