import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';

/**
 * The admin password form. Emits the password; the page logs in and reports errors back.
 */
@Component({
  selector: 'app-login-form',
  imports: [ReactiveFormsModule],
  templateUrl: './login-form.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginFormComponent {
  /** Message to show when the login failed. */
  readonly error = input<string | null>(null);
  /** True while the page is logging in. */
  readonly busy = input(false);
  /** Emitted with the password typed. */
  readonly login = output<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({ password: ['', Validators.required] });
  private readonly passwordBox = viewChild<ElementRef<HTMLInputElement>>('passwordBox');

  /**
   * Puts focus back in the password box after a failed login, so it can be typed again.
   */
  constructor() {
    effect(() => {
      if (this.error()) this.passwordBox()?.nativeElement.focus();
    });
  }

  /**
   * Emits the password when one was typed.
   */
  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.passwordBox()?.nativeElement.focus();
      return;
    }
    this.login.emit(this.form.getRawValue().password);
  }
}
