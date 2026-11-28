import { TestBed } from '@angular/core/testing';
import { PIPELINE_STATUS } from '../../../testing/fixtures';
import { PipelineStatusComponent } from './pipeline-status';

describe('PipelineStatusComponent', () => {
  it('describes the setup, lists counts and sends the queue', () => {
    const fixture = TestBed.createComponent(PipelineStatusComponent);
    fixture.componentRef.setInput('status', PIPELINE_STATUS);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Claude API, claude-opus-5-5, batch every 30 minutes');
    expect(el.querySelector('[aria-label="Jobs by status"]')!.textContent).toContain('Failed: 1');
    let sent = 0;
    fixture.componentInstance.sendNow.subscribe(() => sent++);
    const button = el.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('2 waiting');
    button.click();
    expect(sent).toBe(1);
  });

  it('explains what to set when extraction is off, with no send button', () => {
    const fixture = TestBed.createComponent(PipelineStatusComponent);
    fixture.componentRef.setInput('status', { ...PIPELINE_STATUS, extract_provider: 'none', extract_model: null, first_pass: false, counts: {} });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('add ANTHROPIC_API_KEY or OPENROUTER_API_KEY');
    expect(el.textContent).toContain('titles come from the PDF');
    expect(el.querySelector('button')).toBeNull();
  });
});
