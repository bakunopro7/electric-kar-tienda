import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { IconComponent } from './icon.component';

/**
 * Botón de eliminar con confirmación en línea: el primer clic pregunta, el
 * segundo confirma. Evita borrados por un clic accidental sin abrir un modal.
 *
 *   <ek-delete-btn etiqueta="el cupón DEMO10" (confirmar)="eliminar(c)" />
 */
@Component({
  selector: 'ek-delete-btn',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { class: 'inline-flex', '(keydown.escape)': 'preguntando.set(false)' },
  template: `
    @if (preguntando()) {
      <span class="ek-vista inline-flex items-center gap-1.5" role="group" [attr.aria-label]="'Confirmar eliminación de ' + etiqueta()">
        <button type="button" class="btn-peligro min-h-9 px-3 py-1 text-sm" (click)="confirmar.emit(); preguntando.set(false)">Eliminar</button>
        <button type="button" class="btn-outline min-h-9 px-3 py-1 text-sm" (click)="preguntando.set(false)">No</button>
      </span>
    } @else {
      <button type="button" class="ek-icon-btn hover:bg-peligro/10 hover:text-peligro" [attr.aria-label]="'Eliminar ' + etiqueta()" (click)="preguntando.set(true)">
        <ek-icon name="trash" class="h-5 w-5" />
      </button>
    }
  `,
})
export class DeleteButtonComponent {
  /** Qué se elimina, para lectores de pantalla ("el cupón DEMO10"). */
  readonly etiqueta = input('este registro');
  readonly confirmar = output<void>();
  protected readonly preguntando = signal(false);
}
