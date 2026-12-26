import { TestBed } from '@angular/core/testing';
import { Root } from './root';

it('shows the name of the product', async () => {
  const fixture = TestBed.createComponent(Root);
  await fixture.whenStable();
  expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Dummy-Proof');
});
