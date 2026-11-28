import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * Hero section with a subtitle, heading, description and an optional call to action.
 */
@Component({
  selector: 'app-hero',
  imports: [RouterLink],
  templateUrl: './hero.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroComponent {
  /** Small uppercase label above the heading. */
  readonly subtitle = input.required<string>();
  /** Main heading. May contain simple HTML such as a line break. */
  readonly heading = input.required<string>();
  /** Paragraph under the heading. May contain HTML entities. */
  readonly description = input.required<string>();
  /** Label of the call to action button. No button without it. */
  readonly ctaLabel = input<string>();
  /** Route the call to action links to. */
  readonly ctaRoute = input<string>();
}
