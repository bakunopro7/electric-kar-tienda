import { Component, computed, inject, output, signal } from '@angular/core';
import { AdminService, ImportacionResultado } from '@core/admin.service';
import { NotificationService } from '@core/notification.service';
import { IconComponent } from '@shared/icon.component';

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Carga masiva de productos desde Excel o CSV, en dos pasos:
 * 1. Se sube el archivo y el servidor devuelve una vista previa (no guarda nada).
 * 2. Al confirmar, se vuelve a enviar el mismo archivo y se guardan las filas válidas.
 */
@Component({
  selector: 'ek-importar-productos',
  imports: [IconComponent],
  template: `
    <section class="ek-vista card mt-4" aria-labelledby="ek-importar-titulo">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 id="ek-importar-titulo" class="font-display text-lg font-bold">Importar productos</h3>
          <p class="mt-1 max-w-prose text-sm text-texto-suave">
            Sube un archivo de Excel (.xlsx) o CSV. Si el SKU ya existe, el producto se actualiza; si no, se crea como borrador.
          </p>
        </div>
        <button type="button" class="ek-icon-btn" aria-label="Cerrar importación" (click)="cerrar.emit()">
          <ek-icon name="x" class="h-5 w-5" />
        </button>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-2">
        <label class="btn-primary cursor-pointer text-sm" [class.opacity-50]="ocupado()">
          <ek-icon name="doc" class="h-4 w-4" />
          {{ archivo() ? 'Elegir otro archivo' : 'Elegir archivo' }}
          <input type="file" class="sr-only" accept=".xlsx,.csv" [disabled]="ocupado()" (change)="elegir($event)" />
        </label>
        <button type="button" class="btn-outline text-sm" [disabled]="descargando()" (click)="plantilla('xlsx')">Plantilla Excel</button>
        <button type="button" class="btn-outline text-sm" [disabled]="descargando()" (click)="plantilla('csv')">Plantilla CSV</button>
      </div>

      @if (archivo(); as a) {
        <p class="mt-3 text-sm text-texto-suave">Archivo: <b class="text-texto">{{ a.name }}</b></p>
      }
      @if (analizando()) {
        <p class="mt-3 text-sm text-texto-suave" role="status">Revisando el archivo…</p>
      }
      @if (error()) {
        <p class="mt-3 text-sm text-peligro" role="alert">{{ error() }}</p>
      }

      @if (resultado(); as r) {
        <div class="ek-vista mt-4 border-t border-borde pt-4" aria-live="polite">
          <h4 class="font-display font-bold">{{ r.aplicado ? 'Importación terminada' : 'Vista previa' }}</h4>

          <dl class="mt-3 grid grid-cols-3 gap-2 text-center sm:max-w-md">
            <div class="rounded-ek-md bg-superficie-2 p-3">
              <dd class="ek-num text-2xl font-bold">{{ r.resumen.crear }}</dd>
              <dt class="text-xs text-texto-suave">{{ r.aplicado ? 'creados' : 'se crearán' }}</dt>
            </div>
            <div class="rounded-ek-md bg-superficie-2 p-3">
              <dd class="ek-num text-2xl font-bold">{{ r.resumen.actualizar }}</dd>
              <dt class="text-xs text-texto-suave">{{ r.aplicado ? 'actualizados' : 'se actualizarán' }}</dt>
            </div>
            <div class="rounded-ek-md p-3" [class]="r.resumen.errores ? 'bg-peligro/10 text-peligro' : 'bg-superficie-2'">
              <dd class="ek-num text-2xl font-bold">{{ r.resumen.errores }}</dd>
              <dt class="text-xs">con error</dt>
            </div>
          </dl>

          @if (r.columnasIgnoradas.length) {
            <p class="mt-3 text-sm text-texto-suave">
              Columnas que no se reconocen y se ignoran: <b class="text-texto">{{ r.columnasIgnoradas.join(', ') }}</b>
            </p>
          }

          @if (conError().length) {
            <h5 class="mt-4 text-sm font-semibold">
              {{ r.aplicado ? 'Filas que no se importaron' : 'Filas con error (no se importarán)' }}
            </h5>
            <div class="mt-2 max-h-72 overflow-auto rounded-ek-md border border-borde">
              <table class="ek-tabla">
                <thead>
                  <tr class="border-b border-borde"><th class="!pl-3">Fila</th><th>SKU</th><th>Motivo</th></tr>
                </thead>
                <tbody>
                  @for (f of conError(); track f.fila) {
                    <tr class="border-b border-borde last:border-0 align-top">
                      <td class="ek-num !pl-3">{{ f.fila }}</td>
                      <td class="ek-num whitespace-nowrap">{{ f.sku || '—' }}</td>
                      <td>
                        @for (e of f.errores; track e) { <p>{{ e }}</p> }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }

          <div class="mt-4 flex flex-wrap gap-2">
            @if (!r.aplicado) {
              <button type="button" class="btn-primary" [disabled]="aImportar() === 0 || importando()" (click)="confirmar()">
                {{ importando() ? 'Importando…' : textoConfirmar() }}
              </button>
              <button type="button" class="btn-outline" [disabled]="importando()" (click)="cerrar.emit()">Cancelar</button>
            } @else {
              <button type="button" class="btn-primary" (click)="cerrar.emit()">Listo</button>
            }
          </div>
          @if (!r.aplicado && aImportar() === 0) {
            <p class="mt-2 text-sm text-texto-suave">No hay filas válidas. Corrige el archivo y vuelve a subirlo.</p>
          }
        </div>
      }
    </section>
  `,
})
export class ImportarProductosComponent {
  private readonly admin = inject(AdminService);
  private readonly notifications = inject(NotificationService);

  /** Se emite cuando se guardaron productos, para que la lista se recargue. */
  readonly importado = output<void>();
  readonly cerrar = output<void>();

  readonly archivo = signal<File | null>(null);
  readonly resultado = signal<ImportacionResultado | null>(null);
  readonly analizando = signal(false);
  readonly importando = signal(false);
  readonly descargando = signal(false);
  readonly error = signal<string | null>(null);

  readonly ocupado = computed(() => this.analizando() || this.importando());
  readonly conError = computed(() => this.resultado()?.filas.filter((f) => f.accion === 'error') ?? []);
  readonly aImportar = computed(() => {
    const r = this.resultado()?.resumen;
    return r ? r.crear + r.actualizar : 0;
  });
  readonly textoConfirmar = computed(() => {
    const n = this.aImportar();
    return `Importar ${n} ${n === 1 ? 'producto' : 'productos'}`;
  });

  elegir(evento: Event) {
    const input = evento.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // permite volver a elegir el mismo archivo ya corregido
    if (!file) return;

    this.resultado.set(null);
    this.error.set(null);
    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      this.archivo.set(null);
      this.error.set('Formato no admitido. Sube un archivo .xlsx o .csv.');
      return;
    }
    if (file.size > MAX_BYTES) {
      this.archivo.set(null);
      this.error.set('El archivo pesa más de 5 MB. Divídelo en varios archivos.');
      return;
    }

    this.archivo.set(file);
    this.analizando.set(true);
    this.admin.importarProductos(file, false).subscribe({
      next: (r) => {
        this.resultado.set(r);
        this.analizando.set(false);
      },
      error: (e) => {
        this.error.set(this.mensaje(e, 'No se pudo revisar el archivo.'));
        this.analizando.set(false);
      },
    });
  }

  confirmar() {
    const file = this.archivo();
    if (!file) return;
    this.error.set(null);
    this.importando.set(true);
    this.admin.importarProductos(file, true).subscribe({
      next: (r) => {
        this.resultado.set(r);
        this.importando.set(false);
        const n = r.resumen.crear + r.resumen.actualizar;
        this.notifications.success(`Se importaron ${n} ${n === 1 ? 'producto' : 'productos'}`);
        this.importado.emit();
      },
      error: (e) => {
        this.error.set(this.mensaje(e, 'No se pudo completar la importación.'));
        this.importando.set(false);
      },
    });
  }

  plantilla(formato: 'xlsx' | 'csv') {
    this.descargando.set(true);
    this.admin.plantillaProductos(formato).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `plantilla-productos.${formato}`;
        a.click();
        URL.revokeObjectURL(url);
        this.descargando.set(false);
      },
      error: () => {
        this.notifications.error('No se pudo descargar la plantilla.');
        this.descargando.set(false);
      },
    });
  }

  private mensaje(e: { status?: number; error?: { message?: string | string[] } }, porDefecto: string): string {
    if (e?.status === 401) return 'Tu sesión expiró. Cierra sesión y vuelve a entrar.';
    if (e?.status === 413) return 'El archivo pesa más de 5 MB. Divídelo en varios archivos.';
    const m = e?.error?.message;
    return Array.isArray(m) ? m.join(', ') : m ?? porDefecto;
  }
}
