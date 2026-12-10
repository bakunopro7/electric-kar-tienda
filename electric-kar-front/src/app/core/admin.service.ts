import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../environments/environment';
import { Categoria, Marca, Paginated, Producto } from './models';
import { Rol, UsuarioPanel } from './admin-auth.service';
import { adminContext } from './http-context';

export interface PedidoAdmin {
  id: string;
  folio?: string | null;
  estado: string;
  total: string;
  creadoEn: string;
  cliente?: { id: string; nombre: string; correo: string };
  lineas?: { id: string; cantidad: number; producto?: { nombre: string } }[];
}

export interface ClienteAdmin {
  id: string;
  nombre: string;
  correo: string;
  segmento: string;
  pedidosCount: number;
  totalGastado: string;
  creadoEn: string;
}

export interface UsuarioAdmin extends UsuarioPanel {
  estado: string;
  ultimoAcceso?: string | null;
  creadoEn: string;
}

export interface CuponAdmin {
  id: string;
  codigo: string;
  tipo: string;
  valor: string;
  compraMinima: string;
  usos: number;
  estado: string;
  fechaInicio: string;
  fechaFin: string;
}

export interface CfdiAdmin {
  id: string;
  serieFolio?: string | null;
  uuidFiscal?: string | null;
  receptorNombre: string;
  receptorRfc: string;
  total: string;
  estado: string;
  metodoPago: string;
  fecha: string;
}

export interface DatosFiscales {
  razonSocial: string;
  rfc: string;
  cpFiscal: string;
  regimenFiscal: string;
  usoCfdi: string;
}

export interface CreateUsuarioDto {
  nombre: string;
  correo: string;
  password: string;
  rol: Rol;
}

export interface IntegracionAdmin {
  id: string;
  tipo: string;
  proveedor: string;
  modo: string;
  estado: string;
  webhookUrl?: string | null;
}

export interface MetodoPagoAdmin {
  id: string;
  codigo: string;
  nombre: string;
  comision?: string | null;
  activo: boolean;
}

export interface SesionAdmin {
  id: string;
  dispositivo?: string | null;
  ip?: string | null;
  activa: boolean;
  creadoEn: string;
  usuario?: { id: string; nombre: string; correo: string };
}

export interface ActividadAdmin {
  id: string;
  tipo: string;
  descripcion: string;
  ip?: string | null;
  fecha: string;
  usuario?: { id: string; nombre: string; correo: string };
}

/** Respuesta de la importación masiva de productos (vista previa o resultado). */
export interface ImportacionResultado {
  /** false = vista previa; true = los cambios ya se guardaron. */
  aplicado: boolean;
  resumen: { total: number; crear: number; actualizar: number; errores: number };
  columnasIgnoradas: string[];
  filas: {
    fila: number;
    sku: string;
    nombre: string;
    accion: 'crear' | 'actualizar' | 'error';
    errores: string[];
  }[];
}

/** Categorías y marcas comparten forma; solo la categoría tiene descripción. */
export type TaxonomiaTipo = 'categorias' | 'marcas';

export interface Taxonomia {
  id: string;
  nombre: string;
  slug: string;
  descripcion?: string | null;
}

export interface TaxonomiaDto {
  nombre: string;
  slug: string;
  descripcion?: string;
}

/** Ruta de la API para cada tipo (las categorías viven en `/categories`). */
const RUTA_TAXONOMIA: Record<TaxonomiaTipo, string> = {
  categorias: 'categories',
  marcas: 'marcas',
};

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;
  private readonly ctx = { context: adminContext() };

  // --- Catálogos de apoyo ---------------------------------------------------
  categoriasAll() {
    return this.http.get<Categoria[]>(`${this.api}/categories`, this.ctx);
  }
  marcasAll() {
    return this.http.get<Marca[]>(`${this.api}/marcas`, this.ctx);
  }

  // --- Importación masiva de productos (Excel / CSV) ------------------------
  /** Sin `confirmar` devuelve solo la vista previa; con `confirmar` guarda. */
  importarProductos(file: File, confirmar: boolean) {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<ImportacionResultado>(`${this.api}/products/import`, fd, {
      context: adminContext(),
      params: confirmar ? { confirmar: 'true' } : {},
    });
  }
  plantillaProductos(formato: 'xlsx' | 'csv') {
    return this.http.get(`${this.api}/products/import/plantilla`, {
      context: adminContext(),
      params: { formato },
      responseType: 'blob',
    });
  }

  // --- Categorías y marcas (alta, edición y baja) ---------------------------
  taxonomias(tipo: TaxonomiaTipo) {
    return this.http.get<Taxonomia[]>(`${this.api}/${RUTA_TAXONOMIA[tipo]}`, this.ctx);
  }
  crearTaxonomia(tipo: TaxonomiaTipo, dto: TaxonomiaDto) {
    return this.http.post<Taxonomia>(`${this.api}/${RUTA_TAXONOMIA[tipo]}`, dto, this.ctx);
  }
  actualizarTaxonomia(tipo: TaxonomiaTipo, id: string, dto: TaxonomiaDto) {
    return this.http.patch<Taxonomia>(`${this.api}/${RUTA_TAXONOMIA[tipo]}/${id}`, dto, this.ctx);
  }
  eliminarTaxonomia(tipo: TaxonomiaTipo, id: string) {
    return this.http.delete<{ deleted: boolean }>(`${this.api}/${RUTA_TAXONOMIA[tipo]}/${id}`, this.ctx);
  }

  // --- Subida de imágenes ---------------------------------------------------
  subirImagen(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    return this.http.post<{ url: string }>(`${this.api}/uploads`, fd, {
      context: adminContext(),
    });
  }

  // --- Productos ------------------------------------------------------------
  productos(query: { search?: string; page?: number; limit?: number } = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
    }
    return this.http.get<Paginated<Producto>>(`${this.api}/products`, {
      ...this.ctx,
      params,
    });
  }
  crearProducto(dto: Record<string, unknown>) {
    return this.http.post<Producto>(`${this.api}/products`, dto, this.ctx);
  }
  actualizarProducto(id: string, dto: Record<string, unknown>) {
    return this.http.patch<Producto>(`${this.api}/products/${id}`, dto, this.ctx);
  }
  eliminarProducto(id: string) {
    return this.http.delete(`${this.api}/products/${id}`, this.ctx);
  }

  // --- Pedidos --------------------------------------------------------------
  pedidos(q: { page?: number; limit?: number; estado?: string } = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q) as [string, string | number | undefined][]) {
      if (v != null) params = params.set(k, String(v));
    }
    return this.http.get<Paginated<PedidoAdmin>>(`${this.api}/orders/all`, {
      ...this.ctx,
      params,
    });
  }
  ordersStats() {
    return this.http.get<{ ventasTotal: string; pedidosCount: number; ticketPromedio: string }>(
      `${this.api}/orders/stats`,
      this.ctx,
    );
  }
  actualizarEstadoPedido(id: string, estado: string) {
    return this.http.patch<PedidoAdmin>(
      `${this.api}/orders/${id}/status`,
      { estado },
      this.ctx,
    );
  }

  // --- Clientes -------------------------------------------------------------
  clientes(q: { page?: number; limit?: number } = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q) as [string, number | undefined][]) {
      if (v != null) params = params.set(k, String(v));
    }
    return this.http.get<Paginated<ClienteAdmin>>(`${this.api}/clientes`, {
      ...this.ctx,
      params,
    });
  }
  clientesTop(limit?: number) {
    let params = new HttpParams();
    if (limit != null) params = params.set('limit', String(limit));
    return this.http.get<ClienteAdmin[]>(`${this.api}/clientes/top`, {
      ...this.ctx,
      params,
    });
  }
  clientesStats() {
    return this.http.get<{ total: number }>(`${this.api}/clientes/stats`, this.ctx);
  }
  actualizarSegmento(id: string, segmento: string) {
    return this.http.patch<ClienteAdmin>(
      `${this.api}/clientes/${id}/segmento`,
      { segmento },
      this.ctx,
    );
  }

  // --- Cupones --------------------------------------------------------------
  cupones() {
    return this.http.get<CuponAdmin[]>(`${this.api}/cupones`, this.ctx);
  }
  crearCupon(dto: Record<string, unknown>) {
    return this.http.post<CuponAdmin>(`${this.api}/cupones`, dto, this.ctx);
  }
  eliminarCupon(id: string) {
    return this.http.delete(`${this.api}/cupones/${id}`, this.ctx);
  }

  // --- CFDI -----------------------------------------------------------------
  cfdis(q: { page?: number; limit?: number } = {}) {
    let params = new HttpParams();
    for (const [k, v] of Object.entries(q) as [string, number | undefined][]) {
      if (v != null) params = params.set(k, String(v));
    }
    return this.http.get<Paginated<CfdiAdmin>>(`${this.api}/cfdi`, {
      ...this.ctx,
      params,
    });
  }
  emitirCfdi(dto: Record<string, unknown>) {
    return this.http.post<CfdiAdmin>(`${this.api}/cfdi/emitir`, dto, this.ctx);
  }
  timbrarCfdi(id: string) {
    return this.http.post<CfdiAdmin>(`${this.api}/cfdi/${id}/timbrar`, {}, this.ctx);
  }
  cancelarCfdi(id: string, motivoCancelacion: string, uuidSustituye?: string) {
    return this.http.post<CfdiAdmin>(
      `${this.api}/cfdi/${id}/cancelar`,
      { motivoCancelacion, uuidSustituye: uuidSustituye || undefined },
      this.ctx,
    );
  }
  datosFiscales(clienteId: string) {
    return this.http.get<DatosFiscales | null>(
      `${this.api}/clientes/${clienteId}/datos-fiscales`,
      this.ctx,
    );
  }
  guardarDatosFiscales(clienteId: string, dto: DatosFiscales) {
    return this.http.put<DatosFiscales>(
      `${this.api}/clientes/${clienteId}/datos-fiscales`,
      dto,
      this.ctx,
    );
  }

  // --- Usuarios del panel (SUPER) ------------------------------------------
  usuarios() {
    return this.http.get<UsuarioAdmin[]>(`${this.api}/users`, this.ctx);
  }
  crearUsuario(dto: CreateUsuarioDto) {
    return this.http.post<UsuarioAdmin>(`${this.api}/users`, dto, this.ctx);
  }
  eliminarUsuario(id: string) {
    return this.http.delete(`${this.api}/users/${id}`, this.ctx);
  }

  // --- Integraciones / métodos de pago -------------------------------------
  integraciones() {
    return this.http.get<IntegracionAdmin[]>(`${this.api}/integraciones`, this.ctx);
  }
  crearIntegracion(dto: Record<string, unknown>) {
    return this.http.post<IntegracionAdmin>(`${this.api}/integraciones`, dto, this.ctx);
  }
  eliminarIntegracion(id: string) {
    return this.http.delete(`${this.api}/integraciones/${id}`, this.ctx);
  }
  metodosPago() {
    return this.http.get<MetodoPagoAdmin[]>(`${this.api}/metodos-pago`, this.ctx);
  }
  upsertMetodoPago(dto: Record<string, unknown>) {
    return this.http.put<MetodoPagoAdmin>(`${this.api}/metodos-pago`, dto, this.ctx);
  }

  // --- Sesiones (SUPER) -----------------------------------------------------
  sesiones() {
    return this.http.get<SesionAdmin[]>(`${this.api}/sesiones`, this.ctx);
  }
  cerrarSesion(id: string) {
    return this.http.delete(`${this.api}/sesiones/${id}`, this.ctx);
  }
  cerrarTodasSesiones() {
    return this.http.delete(`${this.api}/sesiones`, this.ctx);
  }

  // --- Auditoría (SUPER) ----------------------------------------------------
  auditoria() {
    return this.http.get<ActividadAdmin[]>(`${this.api}/auditoria`, this.ctx);
  }
}
