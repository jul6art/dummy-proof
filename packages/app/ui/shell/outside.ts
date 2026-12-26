import { Component } from '@angular/core';
import { T } from '../text/translator';

/** What it means to keep the documents out of the repository, said before the person chooses. */
@Component({
  selector: 'dp-outside',
  imports: [T],
  host: { class: 'hint outside' },
  template: `
    <p>{{ 'identity.local' | t }}</p>
    <ul>
      <li>{{ 'identity.local.commit' | t }}</li>
      <li>{{ 'identity.local.back' | t }}</li>
      <li>{{ 'identity.local.clone' | t }}</li>
    </ul>
  `,
})
export class Outside {}
