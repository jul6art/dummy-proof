import { Component } from '@angular/core';

/** The signature of the house. It is the same in every language. */
@Component({
  selector: 'dp-signature',
  template: `
    <a class="signature" href="https://devinthehood.com" target="_blank" rel="noopener">
      Powered by
      <svg viewBox="160 166 198 214" width="16" height="17" aria-hidden="true">
        <path
          d="M252.08 340.03L195.98 299.09L195.98 233.9L252.08 202.81L252.08 174.77L167.18 220.25L167.18 321L252.08 371.87L252.08 340.03Z"
        />
        <path
          d="M266.18 339.03L322.27 298.09L322.27 232.9L266.18 201.81L266.18 173.77L351.08 219.25L351.08 320L266.18 370.87L266.18 339.03Z"
        />
      </svg>
      devinthehood
    </a>
  `,
})
export class Signature {}
