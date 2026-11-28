import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { makeModule } from '../../../testing/fixtures';
import { ModuleTableComponent, PublishChange } from './module-table';

describe('ModuleTableComponent', () => {
  it('lists modules with edit links and emits publish changes', () => {
    TestBed.configureTestingModule({ imports: [ModuleTableComponent], providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ModuleTableComponent);
    fixture.componentRef.setInput('modules', [makeModule({ active: false })]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a')?.getAttribute('href')).toBe('/admin/modules/tomb_of_horrors');
    const changes: PublishChange[] = [];
    fixture.componentInstance.publishChange.subscribe((c) => changes.push(c));
    const box = el.querySelector('input[type=checkbox]') as HTMLInputElement;
    box.click();
    expect(changes).toEqual([{ id: 'tomb_of_horrors', active: true }]);
  });

  it('says so when empty', () => {
    const fixture = TestBed.createComponent(ModuleTableComponent);
    fixture.componentRef.setInput('modules', []);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No modules found');
  });
});
