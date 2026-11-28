import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Site footer.
 */
@Component({
  selector: 'app-footer',
  templateUrl: './footer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FooterComponent {}
