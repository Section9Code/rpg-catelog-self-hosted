import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { AdminShellPage } from './admin-shell';

describe('AdminShellPage', () => {
  it('logs out and goes home', () => {
    TestBed.configureTestingModule({ imports: [AdminShellPage], providers: [provideRouter([]), provideHttpClient()] });
    const logout = vi.spyOn(TestBed.inject(AuthService), 'logout');
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(AdminShellPage);
    fixture.detectChanges();
    const button = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.includes('Log out'));
    button?.click();
    expect(logout).toHaveBeenCalled();
    expect(go).toHaveBeenCalledWith('/');
  });
});
