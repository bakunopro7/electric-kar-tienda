import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AdminService, Taxonomia, TaxonomiaTipo } from '@core/admin.service';
import { NotificationService } from '@core/notification.service';
import { IconComponent } from '@shared/icon.component';
import { slugify } from './slug';

interface Textos {
  titulo: string;
  singular: string;
  nuevo: string;
  vacio: string;
  /** Qué les pasa a los productos al eliminar el registro. */
  avisoEliminar: string;
}

const TEXTOS: Record<TaxonomiaTipo, Textos> = {
  categorias: {
    titulo: 'Categorías',
    singular: 'categoría',
    nuevo: 'Nueva categoría',
    vacio: 'Aún no hay categorías. Crea la primera para organizar el catálogo.',
    avisoEliminar: 'Sus productos no se borran: quedan sin categoría.',
  },
  marcas: {
    titulo: 'Marcas',
    singular: 'marca',
    nuevo: 'Nueva marca',
    vacio: 'Aún no hay marcas. Crea la primera para asignarla a los productos.',
    avisoEliminar: 'Sus productos no se borran: quedan sin marca.',
  },
};

interface Form {
  nombre: string;
  slug: string;
  descripcion: string;
}

const VACIO: Form = { nombre: '', slug: '', descripcion: '' };

/**
 * Alta, edición y baja de categorías y marcas. Es una sola pantalla para las
 * dos porque comparten forma (nombre + slug); el tipo llega en `data.tipo` de
 * la ruta. Las categorías tienen además una descripción.
 */
@Component({
  selector: 'ek-admin-taxonomias',
  imports: [FormsModule, IconComponent],
  template: `
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="ek-panel-titulo">{{ t.titulo }}</h2>
        <p class="text-sm text-texto-suave">{{ items().length }} en total</p>
      </div>
      @if (!formAbierto()) {
        <button type="button" class="btn-primary text-sm" (click)="nuevo()">
          <ek-icon name="plus" class="h-4 w-4" /> {{ t.nuevo }}
        </button>
      }
    </div>

    @if (formAbierto()) {
      <form (ngSubmit)="guardar()" class="ek-vista card mt-4 grid gap-3 sm:grid-cols-2">
        <h3 class="font-display font-bold sm:col-span-2">{{ editandoId() ? 'Editar ' + t.singular : t.nuevo }}</h3>
        <label class="text-sm font-medium">Nombre
          <input [ngModel]="form.nombre" (ngModelChange)="cambiarNombre($event)" name="nombre" required
                 [minlength]="esCategoria ? 2 : 1" maxlength="80" class="ek-input mt-1 w-full" />
        </label>
        <label class="text-sm font-medium">Slug (se usa en la URL)
          <input [ngModel]="form.slug" (ngModelChange)="cambiarSlug($event)" name="slug" required
                 [minlength]="esCategoria ? 2 : 1" maxlength="100" pattern="[a-z0-9]+(-[a-z0-9]+)*"
                 class="ek-input mt-1 w-full" />
        </label>
        @if (esCategoria) {
          <label class="text-sm font-medium sm:col-span-2">Descripción (opcional)
            <textarea aria-label="Descripcion" [(ngModel)]="form.descripcion" name="descripcion" rows="2" maxlength="500" class="ek-input mt-1 w-full"></textarea>
          </label>
        }
        @if (error()) {
          <p class="text-sm text-peligro sm:col-span-2" role="alert">{{ error() }}</p>
        }
        <div class="flex gap-2 sm:col-span-2">
          <button type="submit" class="btn-primary" [disabled]="guardando()">
            {{ guardando() ? 'Guardando…' : editandoId() ? 'Guardar cambios' : 'Crear ' + t.singular }}
          </button>
          <button type="button" class="btn-outline" (click)="cerrarForm()">Cancelar</button>
        </div>
      </form>
    }

    <div class="card mt-4 overflow-x-auto">
      @if (cargando()) {
        <p class="text-sm text-texto-suave" role="status">Cargando…</p>
      } @else if (errorCarga()) {
        <p class="text-sm text-peligro" role="alert">No se pudieron cargar los datos. <button type="button" class="underline" (click)="cargar()">Reintentar</button></p>
      } @else if (items().length === 0) {
        <p class="text-sm text-texto-suave">{{ t.vacio }}</p>
      } @else {
        <table class="ek-tabla">
          <thead class="text-left text-texto-suave">
            <tr class="border-b border-borde">
              <th class="py-2 font-medium">Nombre</th>
              <th class="font-medium">Slug</th>
              @if (esCategoria) { <th class="hidden font-medium md:table-cell">Descripción</th> }
              <th class="w-28"><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            @for (item of items(); track item.id) {
              <tr class="border-b border-borde last:border-0">
                @if (porEliminar() === item.id) {
                  <td class="py-3" [attr.colspan]="esCategoria ? 4 : 3">
                    <div class="flex flex-wrap items-center gap-3">
                      <span>¿Eliminar <b>{{ item.nombre }}</b>? {{ t.avisoEliminar }}</span>
                      <button type="button" class="btn-peligro px-3 py-1.5 text-sm" [disabled]="eliminando()" (click)="eliminar(item)">
                        {{ eliminando() ? 'Eliminando…' : 'Eliminar' }}
                      </button>
                      <button type="button" class="btn-outline px-3 py-1.5 text-sm" (click)="porEliminar.set(null)">Conservar</button>
                    </div>
                  </td>
                } @else {
                  <td class="py-2.5 font-semibold">{{ item.nombre }}</td>
                  <td class="ek-num text-texto-suave">{{ item.slug }}</td>
                  @if (esCategoria) { <td class="hidden max-w-xs truncate text-texto-suave md:table-cell">{{ item.descripcion || '—' }}</td> }
                  <td class="whitespace-nowrap text-right">
                    <button type="button" class="ek-icon-btn inline-grid hover:text-marca" [attr.aria-label]="'Editar ' + item.nombre" (click)="editar(item)">
                      <ek-icon name="pencil" class="h-5 w-5" />
                    </button>
                    <button type="button" class="ek-icon-btn inline-grid hover:bg-peligro/10 hover:text-peligro" [attr.aria-label]="'Eliminar ' + item.nombre" (click)="porEliminar.set(item.id)">
                      <ek-icon name="trash" class="h-5 w-5" />
                    </button>
                  </td>
                }
              </tr>
            }
          </tbody>
        </table>
      }
    </div>
  `,
})
export class TaxonomiasComponent {
  private readonly admin = inject(AdminService);
  private readonly notifications = inject(NotificationService);

  protected readonly tipo: TaxonomiaTipo =
    inject(ActivatedRoute).snapshot.data['tipo'] === 'marcas' ? 'marcas' : 'categorias';
  protected readonly esCategoria = this.tipo === 'categorias';
  protected readonly t = TEXTOS[this.tipo];

  readonly items = signal<Taxonomia[]>([]);
  readonly cargando = signal(true);
  readonly errorCarga = signal(false);
  readonly formAbierto = signal(false);
  readonly editandoId = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly eliminando = signal(false);
  readonly porEliminar = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  form: Form = { ...VACIO };
  /** Mientras el usuario no toque el slug, se deriva del nombre. */
  private slugManual = false;

  constructor() {
    this.cargar();
  }

  nuevo() {
    this.form = { ...VACIO };
    this.slugManual = false;
    this.editandoId.set(null);
    this.error.set(null);
    this.formAbierto.set(true);
  }

  editar(item: Taxonomia) {
    this.form = { nombre: item.nombre, slug: item.slug, descripcion: item.descripcion ?? '' };
    // Al editar no se regenera el slug: cambiarlo rompería enlaces existentes.
    this.slugManual = true;
    this.editandoId.set(item.id);
    this.porEliminar.set(null);
    this.error.set(null);
    this.formAbierto.set(true);
  }

  cerrarForm() {
    this.formAbierto.set(false);
    this.editandoId.set(null);
    this.error.set(null);
  }

  cambiarNombre(nombre: string) {
    this.form.nombre = nombre;
    if (!this.slugManual) this.form.slug = slugify(nombre);
  }

  cambiarSlug(slug: string) {
    this.form.slug = slug;
    this.slugManual = true;
  }

  guardar() {
    const nombre = this.form.nombre.trim();
    const slug = slugify(this.form.slug);
    const minimo = this.esCategoria ? 2 : 1;
    if (nombre.length < minimo || slug.length < minimo) {
      this.error.set(`Escribe un nombre y un slug de al menos ${minimo} ${minimo === 1 ? 'carácter' : 'caracteres'}.`);
      return;
    }

    const dto: { nombre: string; slug: string; descripcion?: string } = { nombre, slug };
    if (this.esCategoria) dto.descripcion = this.form.descripcion.trim();

    this.error.set(null);
    this.guardando.set(true);
    const id = this.editandoId();
    const peticion = id
      ? this.admin.actualizarTaxonomia(this.tipo, id, dto)
      : this.admin.crearTaxonomia(this.tipo, dto);

    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.cerrarForm();
        this.notifications.success(id ? 'Cambios guardados' : `Se creó la ${this.t.singular}`);
        this.cargar();
      },
      error: (e: { error?: { message?: string | string[] } }) => {
        const m = e?.error?.message;
        this.error.set(Array.isArray(m) ? m.join(', ') : m ?? 'No se pudo guardar. Intenta de nuevo.');
        this.guardando.set(false);
      },
    });
  }

  eliminar(item: Taxonomia) {
    this.eliminando.set(true);
    this.admin.eliminarTaxonomia(this.tipo, item.id).subscribe({
      next: () => {
        this.eliminando.set(false);
        this.porEliminar.set(null);
        if (this.editandoId() === item.id) this.cerrarForm();
        this.notifications.success(`Se eliminó ${item.nombre}`);
        this.cargar();
      },
      error: () => {
        this.eliminando.set(false);
        this.notifications.error(`No se pudo eliminar ${item.nombre}.`);
      },
    });
  }

  cargar() {
    this.cargando.set(true);
    this.errorCarga.set(false);
    this.admin.taxonomias(this.tipo).subscribe({
      next: (list) => {
        this.items.set(list);
        this.cargando.set(false);
      },
      error: () => {
        this.errorCarga.set(true);
        this.cargando.set(false);
      },
    });
  }
}
