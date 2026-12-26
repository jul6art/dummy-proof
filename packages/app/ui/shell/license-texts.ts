import { Component } from '@angular/core';
import { T } from '../text/translator';

/** Where each license is published. The app opens them in the browser of the person, and reads none itself. */
const published = {
  MIT: 'https://opensource.org/license/mit',
  'Apache-2.0': 'https://www.apache.org/licenses/LICENSE-2.0',
  'GPL-3.0': 'https://www.gnu.org/licenses/gpl-3.0.html',
  'AGPL-3.0': 'https://www.gnu.org/licenses/agpl-3.0.html',
  'MPL-2.0': 'https://www.mozilla.org/MPL/2.0/',
};

/** The whole texts of the licenses: a sentence says what one allows, and does not replace it. */
@Component({
  selector: 'dp-license-texts',
  imports: [T],
  host: { class: 'hint' },
  template: `
    <p>{{ 'license.texts' | t }}</p>
    <ul class="license-links">
      @for (one of licenses; track one[0]) {
        <li><a [href]="one[1]" target="_blank" rel="noopener">{{ one[0] }}</a></li>
      }
    </ul>
  `,
})
export class LicenseTexts {
  protected readonly licenses = Object.entries(published);
}
