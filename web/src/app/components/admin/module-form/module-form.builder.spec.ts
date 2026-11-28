import { TestBed } from '@angular/core/testing';
import { NonNullableFormBuilder } from '@angular/forms';
import { makeModule } from '../../../testing/fixtures';
import { buildModuleForm, readModuleForm, resetModuleForm } from './module-form.builder';

describe('module form builder', () => {
  const fb = (): NonNullableFormBuilder => TestBed.inject(NonNullableFormBuilder);

  it('round trips a module through the form', () => {
    const { id, created_at, updated_at, ...input } = makeModule({
      characters: [{ name: 'A', description: 'd', role: 'boss', location: 'l', alignment: 'neutral' }],
      adventure_locations: [{ name: 'L', description: 'd', type: 'cave', sub_locations: [{ name: 'S', description: 'x' }] }],
      rumours: [{ text: 'r', is_true: true, notes: '' }],
    });
    expect(id && created_at && updated_at).toBeTruthy();
    expect(readModuleForm(buildModuleForm(fb(), input))).toEqual(input);
  });

  it('starts blank and invalid for a new module', () => {
    const form = buildModuleForm(fb());
    expect(form.valid).toBe(false);
    expect(form.controls.system_family.value).toBe('Other');
  });

  it('rebuilds lists when reset with other values', () => {
    const form = buildModuleForm(fb(), makeModule());
    resetModuleForm(fb(), form, makeModule({ hooks: [{ title: 'a', description: '' }, { title: 'b', description: '' }] }));
    expect(form.controls.hooks.length).toBe(2);
  });
});
