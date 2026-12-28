import { report } from './troubles.ts';

/**
 * A closed frame sends no forms and doesn't even say `submit`, though most forms in React wait for that. So a click on the button of a form says it, also the
 * click that the browser makes when somebody presses Enter. And a link would lead the frame away from its page, which ends it, so it is stopped.
 */
export function listenForClicks(): void {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    if (link && !link.getAttribute('href')?.startsWith('#')) {
      event.preventDefault();
      report('A link was not opened, because an extension can not lead to other pages');
      return;
    }
    const button = event.target.closest<HTMLButtonElement | HTMLInputElement>('button, input[type=submit], input[type=image]');
    const form = button?.form;
    if (!button || !form || button.disabled || (button instanceof HTMLButtonElement && button.type !== 'submit')) return;
    event.preventDefault();
    if (!form.noValidate && !button.formNoValidate && !form.reportValidity()) return;
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: button }));
  });
}
