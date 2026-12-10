import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AdminAuthService } from '@core/admin-auth.service';
import { IconComponent } from '@shared/icon.component';

@Component({
  selector: 'ek-admin-login',
  imports: [FormsModule, IconComponent],
  template: `
    <div class="ek-grid-overlay absolute inset-0 opacity-50"></div>
    <div class="relative grid min-h-screen place-items-center p-4">
      <div class="w-full max-w-sm rounded-ek-lg bg-white p-8 text-navy-900 shadow-2xl dark:bg-navy-800 dark:text-white">

        <div class="mb-6 flex items-center gap-2.5">
          <span class="grid h-10 w-10 place-items-center rounded-ek-md bg-voltaje text-navy-900">
            <ek-icon name="bolt" class="h-6 w-6" />
          </span>
          <div>
            <div class="font-display text-lg font-bold">electrick<span class="text-marca">-Kar</span></div>
            <small class="text-xs text-texto-suave">Panel de administración</small>
          </div>
        </div>

        <form (ngSubmit)="submit()" class="space-y-3">
          <div>
            <label class="text-sm font-semibold">Correo</label>
            <input aria-label="admin@electrick-kar.mx" [(ngModel)]="correo" name="correo" type="email" required class="ek-input mt-1 w-full" placeholder="admin@electrick-kar.mx" />
          </div>
          <div>
            <label class="text-sm font-semibold">Contraseña</label>
            <div class="relative mt-1">
              <input aria-label="Password" [(ngModel)]="password" name="password" [type]="showPass() ? 'text' : 'password'" required class="ek-input w-full pr-10" />
              <button type="button" (click)="showPass.set(!showPass())" class="absolute right-3 top-1/2 -translate-y-1/2 text-texto-tenue" [attr.aria-label]="showPass() ? 'Ocultar contraseña' : 'Mostrar contraseña'">
                <ek-icon [name]="showPass() ? 'eye-off' : 'eye'" class="h-5 w-5" />
              </button>
            </div>
          </div>
          @if (error()) {
            <p class="text-sm text-peligro">{{ error() }}</p>
          }
          <button type="submit" class="btn-primary w-full" [disabled]="loading()">
            {{ loading() ? 'Entrando…' : 'Entrar al panel' }}
          </button>
        </form>
      </div>
    </div>
  `,
  host: { class: 'relative block min-h-screen bg-navy-900 text-white' },
})
export class AdminLoginComponent {
  private readonly auth = inject(AdminAuthService);
  private readonly router = inject(Router);

  correo = '';
  password = '';
  readonly loading = signal(false);
  readonly showPass = signal(false);
  readonly error = signal<string | null>(null);

  submit() {
    this.error.set(null);
    this.loading.set(true);
    this.auth.login(this.correo, this.password).subscribe({
      next: () => this.router.navigateByUrl('/admin'),
      error: (e: { status?: number }) => {
        const status = e?.status ?? 0;
        const msg =
          status === 401
            ? 'Correo o contraseña incorrectos.'
            : status === 400
              ? 'Revisa el correo y la contraseña ingresados.'
              : status === 0 || status >= 500
                ? 'No se pudo conectar con el servidor. Intenta de nuevo.'
                : 'No se pudo iniciar sesión. Intenta de nuevo.';
        this.error.set(msg);
        this.loading.set(false);
      },
    });
  }
}
