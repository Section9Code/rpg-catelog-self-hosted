import { ACTIVE_STATUSES, formatBytes, formatCost, jobCost, jobStatusLabel, kindLabel, sourceLabel } from './job-labels';

describe('job labels', () => {
  it('names statuses, kinds and sources', () => {
    expect(jobStatusLabel('quick_filled')).toBe('Live, waiting for batch');
    expect(kindLabel('handout_or_sheet')).toBe('Handout or sheet');
    expect(sourceLabel('manual')).toBe('You');
    expect(sourceLabel(undefined)).toBe('Not set');
    expect(ACTIVE_STATUSES).toContain('extracting');
  });

  it('adds up and formats costs', () => {
    expect(jobCost({})).toBeNull();
    const both = jobCost({
      quick_usage: { input_tokens: 1, output_tokens: 0, cost: 0.001 },
      usage: { input_tokens: 1, output_tokens: 1, cost: 0.5 },
    });
    expect(both).toBeCloseTo(0.501);
    expect(formatCost(null)).toBe('-');
    expect(formatCost(0)).toBe('$0');
    expect(formatCost(0.0013)).toBe('$0.0013');
    expect(formatCost(1.234)).toBe('$1.23');
  });

  it('formats file sizes', () => {
    expect(formatBytes(10)).toBe('1 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
