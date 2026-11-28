import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CatalogMetaService } from '../../../services/catalog-meta.service';
import { ModuleService } from '../../../services/module.service';
import { makeModule } from '../../../testing/fixtures';
import { ModuleEditorPage } from './module-editor';

describe('ModuleEditorPage', () => {
  /**
   * Renders the editor for an id, with a mock service.
   */
  function render(id: string, service: Partial<Record<keyof ModuleService, unknown>>) {
    TestBed.configureTestingModule({
      imports: [ModuleEditorPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id })) } },
        { provide: ModuleService, useValue: { get: () => of(makeModule()), ...service } },
        { provide: CatalogMetaService, useValue: { invalidate: vi.fn() } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ModuleEditorPage);
    fixture.detectChanges();
    const page = fixture.componentInstance as unknown as {
      onSave: (i: object) => void;
      onDelete: () => void;
      onCover: (f: File) => void;
      onReExtract: () => void;
      onUnlock: (field: string) => void;
    };
    return { fixture, page, navigate, el: fixture.nativeElement as HTMLElement };
  }

  it('loads and shows the module with its cover panel', () => {
    const { el } = render('tomb_of_horrors', {});
    expect(el.querySelector('h1')?.textContent).toContain('Tomb of Horrors');
    expect(el.querySelector('app-cover-upload')).toBeTruthy();
  });

  it('starts a new module and moves to its URL once created', () => {
    const create = vi.fn(() => of(makeModule({ id: 'new_one' })));
    const { el, page, navigate } = render('new', { create });
    expect(el.querySelector('h1')?.textContent).toContain('New module');
    page.onSave({ module_name: 'New One' });
    expect(create).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/admin/modules', 'new_one'], { replaceUrl: true });
  });

  it('shows the API error when saving fails', () => {
    const update = () => throwError(() => new HttpErrorResponse({ status: 400, error: { error: '"characters[0].role" must be a string' } }));
    const { fixture, page, el } = render('tomb_of_horrors', { update });
    page.onSave({});
    fixture.detectChanges();
    expect(el.textContent).toContain('characters[0].role');
  });

  it('deletes after confirming', () => {
    const remove = vi.fn(() => of(undefined));
    const { page, navigate } = render('tomb_of_horrors', { remove });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    page.onDelete();
    expect(remove).toHaveBeenCalledWith('tomb_of_horrors');
    expect(navigate).toHaveBeenCalledWith(['/admin/modules']);
  });

  it('does not delete when the admin cancels', () => {
    const remove = vi.fn(() => of(undefined));
    const { page } = render('tomb_of_horrors', { remove });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    page.onDelete();
    expect(remove).not.toHaveBeenCalled();
  });

  it('uploads a cover', () => {
    const uploadCover = vi.fn(() => of(makeModule({ cover_image_thumb: 'images/x/x_thumb.webp' })));
    const { fixture, page, el } = render('tomb_of_horrors', { uploadCover });
    page.onCover(new File(['x'], 'c.png'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Cover replaced');
  });

  it('says when the module does not exist', () => {
    const { el } = render('nope', { get: () => throwError(() => new Error('404')) });
    expect(el.querySelector('h1')?.textContent).toContain('Module not found');
  });

  it('queues a re-extraction and shows the record as still filling in', () => {
    const reExtract = vi.fn(() => of({}));
    const { fixture, page, el } = render('tomb_of_horrors', {
      get: () => of(makeModule({ library_item_id: 'item1', fill_status: 'complete' })),
      reExtract,
    });
    expect(el.querySelector('app-fill-status')).toBeTruthy();
    page.onReExtract();
    fixture.detectChanges();
    expect(reExtract).toHaveBeenCalledWith('tomb_of_horrors');
    expect(el.textContent).toContain('Still filling in');
    expect(el.textContent).toContain('Queued for extraction');
  });

  it('unlocks a field and reports errors', () => {
    const unlock = vi.fn(() => of(makeModule({ edited_fields: [] })));
    const { fixture, page, el } = render('tomb_of_horrors', { unlock });
    page.onUnlock('author');
    fixture.detectChanges();
    expect(unlock).toHaveBeenCalledWith('tomb_of_horrors', 'author');
    expect(el.textContent).toContain('Author unlocked');
  });
});
