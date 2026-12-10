import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminAuthService } from '@core/admin-auth.service';
import { AdminService } from '@core/admin.service';
import { Categoria, Marca, Producto } from '@core/models';
import { MoneyPipe } from '@shared/money.pipe';
import { DeleteButtonComponent } from '@shared/delete-button.component';
import { IconComponent } from '@shared/icon.component';
import { ImportarProductosComponent } from '../importar/importar-productos.component';

interface ProductoForm {
  nombre: string;
  sku: string;
  precio: number | null;
  existencias: number | null;
  categoriaId: string;
  marcaId: string;
  descripcion: string;
  estado: string;
  imagenes: string[];
}

const VACIO: ProductoForm = {
  nombre: '', sku: '', precio: null, existencias: 0,
  categoriaId: '', marcaId: '', descripcion: '', estado: 'BORRADOR', imagenes: [],
};

@Component({
  selector: 'ek-admin-productos',
  imports: [FormsModule, MoneyPipe, DeleteButtonComponent, IconComponent, ImportarProductosComponent],
  template: `
    <div class="flex items-center justify-between gap-3">
      <h2 class="ek-panel-titulo">Productos</h2>
      @if (puedeEscribir()) {
        <div class="flex flex-wrap justify-end gap-2">
          <button type="button" class="btn-outline text-sm" [attr.aria-expanded]="mostrarImportar()" (click)="mostrarImportar.set(!mostrarImportar())">
            <ek-icon name="doc" class="h-4 w-4" /> Importar
          </button>
          <button type="button" class="btn-primary text-sm" (click)="nuevo()">
            <ek-icon name="plus" class="h-4 w-4" /> Nuevo producto
          </button>
        </div>
      }
    </div>

    @if (mostrarImportar()) {
      <ek-importar-productos (importado)="recargar()" (cerrar)="mostrarImportar.set(false)" />
    }

    @if (mostrarForm()) {
      <form (ngSubmit)="guardar()" class="card mt-4 grid gap-3 sm:grid-cols-2">
        <input aria-label="Nombre" [(ngModel)]="form.nombre" name="nombre" placeholder="Nombre" required class="ek-input" />
        <input aria-label="SKU" [(ngModel)]="form.sku" name="sku" placeholder="SKU" required class="ek-input" />
        <input aria-label="Precio" [(ngModel)]="form.precio" name="precio" type="number" step="0.01" placeholder="Precio" required class="ek-input" />
        <input aria-label="Existencias" [(ngModel)]="form.existencias" name="existencias" type="number" placeholder="Existencias" class="ek-input" />
        <select aria-label="Categoriaid" [(ngModel)]="form.categoriaId" name="categoriaId" class="ek-input">
          <option value="">— Categoría —</option>
          @for (c of categorias(); track c.id) { <option [value]="c.id">{{ c.nombre }}</option> }
        </select>
        <select aria-label="Marcaid" [(ngModel)]="form.marcaId" name="marcaId" class="ek-input">
          <option value="">— Marca —</option>
          @for (m of marcas(); track m.id) { <option [value]="m.id">{{ m.nombre }}</option> }
        </select>
        <select aria-label="Estado" [(ngModel)]="form.estado" name="estado" class="ek-input">
          <option value="BORRADOR">Borrador</option>
          <option value="PUBLICADO">Publicado</option>
          <option value="PROGRAMADO">Programado</option>
        </select>
        <input aria-label="Descripción" [(ngModel)]="form.descripcion" name="descripcion" placeholder="Descripción" class="ek-input sm:col-span-2" />

        <!-- Imágenes -->
        <div class="sm:col-span-2">
          <label class="text-sm font-semibold">Imágenes</label>
          <div class="mt-2 flex flex-wrap items-center gap-3">
            @for (img of form.imagenes; track img; let i = $index) {
              <div class="relative h-20 w-20 overflow-hidden rounded-ek-sm border border-borde">
                <img [src]="img" alt="" class="h-full w-full object-cover" />
                <button type="button" (click)="quitarImagen(i)" [attr.aria-label]="'Quitar imagen ' + (i + 1)"
                        class="absolute right-0.5 top-0.5 grid h-7 w-7 place-items-center rounded-full bg-peligro text-white transition-transform hover:scale-110"><ek-icon name="x" class="h-4 w-4" /></button>
              </div>
            }
            <label class="grid h-20 w-20 cursor-pointer place-items-center rounded-ek-sm border-2 border-dashed border-borde text-texto-suave hover:border-azul-500 hover:text-marca">
              @if (subiendo()) { <span class="text-sm">Subiendo…</span> } @else { <ek-icon name="plus" class="h-6 w-6" /> }
              <span class="sr-only">Agregar imagen</span>
              <input type="file" accept="image/*" class="hidden" (change)="onFile($event)" [disabled]="subiendo()" />
            </label>
          </div>
        </div>

        @if (error()) { <p class="text-sm text-peligro sm:col-span-2">{{ error() }}</p> }
        <div class="flex gap-2 sm:col-span-2">
          <button type="submit" class="btn-primary" [disabled]="saving()">{{ saving() ? 'Guardando…' : (editId() ? 'Guardar cambios' : 'Crear') }}</button>
          <button type="button" class="btn-outline" (click)="mostrarForm.set(false)">Cancelar</button>
        </div>
      </form>
    }

    <div class="mt-4">
      <input aria-label="Buscar por nombre o SKU…" [(ngModel)]="search" (keyup.enter)="buscar()" placeholder="Buscar por nombre o SKU…" class="ek-input w-full max-w-sm" />
    </div>

    <div class="card mt-3 overflow-x-auto">
      @if (loading()) {
        <p class="text-sm text-texto-suave" role="status">Cargando…</p>
      } @else if (productos().length === 0) {
        <p class="text-sm text-texto-suave">Sin productos.</p>
      } @else {
        <table class="ek-tabla">
          <thead class="text-left text-texto-suave">
            <tr class="border-b border-borde">
              <th class="py-2">Producto</th><th>SKU</th><th>Categoría</th><th>Precio</th><th>Stock</th><th>Estado</th><th></th>
            </tr>
          </thead>
          <tbody>
            @for (p of productos(); track p.id) {
              <tr class="border-b border-borde">
                <td class="py-2.5 font-semibold">{{ p.nombre }}</td>
                <td class="font-mono text-xs">{{ p.sku }}</td>
                <td class="text-texto-suave">{{ p.categoria?.nombre || '—' }}</td>
                <td class="font-mono">{{ p.precio | money }}</td>
                <td><span [class.text-peligro]="p.existencias <= 5">{{ p.existencias }}</span></td>
                <td><span class="rounded-full px-2 py-0.5 text-xs font-semibold" [class]="p.estado === 'PUBLICADO' ? 'bg-exito/15 text-exito' : 'bg-superficie-2'">{{ p.estado }}</span></td>
                <td class="whitespace-nowrap text-right">
                  @if (puedeEscribir()) {
                    <button type="button" class="ek-icon-btn inline-grid hover:text-marca" [attr.aria-label]="'Editar ' + p.nombre" (click)="editar(p)"><ek-icon name="pencil" class="h-5 w-5" /></button>
                    <ek-delete-btn [etiqueta]="p.nombre" (confirmar)="eliminar(p)" />
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>

        @if (meta(); as m) {
          @if (m.pages > 1) {
            <div class="mt-4 flex items-center justify-center gap-3 text-sm">
              <button type="button" class="btn-outline px-3 py-1" [disabled]="m.page <= 1" (click)="irPagina(m.page - 1)">‹</button>
              <span>Página {{ m.page }} de {{ m.pages }}</span>
              <button type="button" class="btn-outline px-3 py-1" [disabled]="m.page >= m.pages" (click)="irPagina(m.page + 1)">›</button>
            </div>
          }
        }
      }
    </div>
  `,
})
export class ProductosComponent {
  private readonly admin = inject(AdminService);
  private readonly auth = inject(AdminAuthService);

  readonly productos = signal<Producto[]>([]);
  readonly meta = signal<{ page: number; pages: number } | null>(null);
  readonly categorias = signal<Categoria[]>([]);
  readonly marcas = signal<Marca[]>([]);
  readonly loading = signal(true);
  readonly mostrarForm = signal(false);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly editId = signal<string | null>(null);
  readonly subiendo = signal(false);

  search = '';
  private page = 1;
  form: ProductoForm = { ...VACIO, imagenes: [] };

  readonly puedeEscribir = computed(() => this.auth.hasRole('ADMIN', 'SUPER'));
  readonly mostrarImportar = signal(false);

  constructor() {
    this.admin.categoriasAll().subscribe((c) => this.categorias.set(c));
    this.admin.marcasAll().subscribe({ next: (m) => this.marcas.set(m), error: () => {} });
    this.cargar();
  }

  nuevo() {
    this.form = { ...VACIO, imagenes: [] };
    this.editId.set(null);
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  editar(p: Producto) {
    this.form = {
      nombre: p.nombre, sku: p.sku, precio: Number(p.precio),
      existencias: p.existencias, categoriaId: p.categoriaId ?? '',
      marcaId: p.marcaId ?? '', descripcion: p.descripcion ?? '', estado: p.estado,
      imagenes: [...(p.imagenes ?? [])],
    };
    this.editId.set(p.id);
    this.error.set(null);
    this.mostrarForm.set(true);
  }

  onFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.subiendo.set(true);
    this.admin.subirImagen(file).subscribe({
      next: (r) => {
        this.form.imagenes = [...this.form.imagenes, r.url];
        this.subiendo.set(false);
        input.value = '';
      },
      error: () => {
        this.error.set('No se pudo subir la imagen');
        this.subiendo.set(false);
      },
    });
  }

  quitarImagen(i: number) {
    this.form.imagenes = this.form.imagenes.filter((_, idx) => idx !== i);
  }

  guardar() {
    this.error.set(null);
    this.saving.set(true);
    const dto: Record<string, unknown> = {
      nombre: this.form.nombre,
      sku: this.form.sku,
      precio: Number(this.form.precio),
      existencias: Number(this.form.existencias ?? 0),
      estado: this.form.estado,
      categoriaId: this.form.categoriaId || undefined,
      marcaId: this.form.marcaId || undefined,
      descripcion: this.form.descripcion || undefined,
      imagenes: this.form.imagenes,
    };
    const id = this.editId();
    const req = id ? this.admin.actualizarProducto(id, dto) : this.admin.crearProducto(dto);
    req.subscribe({
      next: () => { this.saving.set(false); this.mostrarForm.set(false); this.cargar(); },
      error: (e: { error?: { message?: string | string[] } }) => {
        const m = e?.error?.message;
        this.error.set(Array.isArray(m) ? m.join(', ') : m ?? 'No se pudo guardar');
        this.saving.set(false);
      },
    });
  }

  eliminar(p: Producto) {
    this.admin.eliminarProducto(p.id).subscribe(() => this.cargar());
  }

  /** Tras una importación: vuelve a la primera página para ver lo nuevo. */
  recargar() { this.page = 1; this.cargar(); }

  buscar() { this.page = 1; this.cargar(); }
  irPagina(n: number) { this.page = n; this.cargar(); }

  private cargar() {
    this.loading.set(true);
    this.admin.productos({ search: this.search || undefined, page: this.page, limit: 15 }).subscribe({
      next: (r) => {
        this.productos.set(r.data);
        this.meta.set({ page: r.meta.page, pages: r.meta.pages });
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
