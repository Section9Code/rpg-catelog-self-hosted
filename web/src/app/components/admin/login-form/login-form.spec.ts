import { TestBed } from '@angular/core/testing';
import { LoginFormComponent } from './login-form';

describe('LoginFormComponent', () => {
  it('emits the password and shows errors', () => {
    const fixture = TestBed.createComponent(LoginFormComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const sent: string[] = [];
    fixture.componentInstance.login.subscribe((p) => sent.push(p));
    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    expect(sent).toEqual([]);
    const box = el.querySelector('#admin-password') as HTMLInputElement;
    box.value = 'secret';
    box.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    expect(sent).toEqual(['secret']);
    fixture.componentRef.setInput('error', 'Wrong password');
    fixture.detectChanges();
    expect(el.querySelector('#login-error')?.textContent).toContain('Wrong password');
    expect(box.getAttribute('aria-describedby')).toBe('login-error');
  });
});
