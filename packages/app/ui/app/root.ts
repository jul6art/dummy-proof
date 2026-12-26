import { Component } from '@angular/core';

@Component({
  selector: 'dp-root',
  template: '<h1>{{ name }}</h1>',
})
export class Root {
  protected readonly name = 'Dummy-Proof';
}
