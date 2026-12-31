import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import '@/modules/i18n';
import type { PendingPermissionRequest } from '@/shared/types';
import PermissionContext from '@/modules/chat/context/PermissionContext';
import { AskUserQuestionPanel } from '@/modules/chat/tools/InteractiveRenderers/AskUserQuestionPanel';
import { PlanDisplay } from '@/modules/chat/tools/PlanDisplay';

/** Answers are sent by clicking only: Enter also confirms an input method's candidate, which used to send half a sentence. */

const option = (label: string) => ({ label, description: '' });
const questions = [
  { question: 'Which colour?', header: 'Colour', options: [option('Red'), option('Blue')], multiSelect: false },
  { question: 'Which size?', header: 'Size', options: [option('Small'), option('Large')], multiSelect: false },
];

const renderQuestions = (asked: typeof questions) => {
  const decide = vi.fn();
  render(<AskUserQuestionPanel
    request={{ requestId: 'req-1', toolName: 'AskUserQuestion', input: { questions: asked } }}
    onDecision={decide}
  />);
  return decide;
};

it('keeps a typed answer of several lines until Submit is clicked', () => {
  const decide = renderQuestions([questions[0]]);
  fireEvent.click(screen.getByRole('button', { name: /Other/ }));
  const box = screen.getByRole('textbox');
  fireEvent.change(box, { target: { value: 'green\n1 of them' } });
  expect(fireEvent.keyDown(box, { key: 'Enter' })).toBe(true);
  fireEvent.keyDown(box, { key: '1' });
  fireEvent.keyDown(box, { key: 'Escape' });
  expect(decide).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(decide.mock.calls[0][1].updatedInput.answers).toEqual({ 'Which colour?': 'green\n1 of them' });
});

it('neither advances nor skips from the keyboard, but still picks options by number', () => {
  const decide = renderQuestions(questions);
  const option2 = screen.getByRole('button', { name: /Blue/ });
  fireEvent.keyDown(option2, { key: '2' });
  fireEvent.keyDown(option2, { key: 'Enter' });
  expect(screen.getByText('Which colour?')).toBeTruthy();
  // Claimed, so it does not stop the run through the app-wide shortcut either.
  expect(fireEvent.keyDown(option2, { key: 'Escape' })).toBe(false);
  expect(decide).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByRole('button', { name: /Large/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  expect(decide.mock.calls[0][1].updatedInput.answers).toEqual({ 'Which colour?': 'Blue', 'Which size?': 'Large' });
});

it('sends a plan back with what should change', () => {
  const decide = vi.fn();
  const request: PendingPermissionRequest = { requestId: 'plan-1', toolName: 'ExitPlanMode', input: {} };
  render(
    <PermissionContext.Provider value={{ pendingPermissionRequests: [request], handlePermissionDecision: decide }}>
      <PlanDisplay title="Plan" content="" toolName="ExitPlanMode" />
    </PermissionContext.Provider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Revise' }));
  expect(decide).not.toHaveBeenCalled();
  const box = screen.getByRole('textbox');
  fireEvent.change(box, { target: { value: ' Keep port 3002 ' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(decide).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
  expect(decide.mock.calls).toEqual([
    ['plan-1', { allow: false, message: 'User asked to revise the plan: Keep port 3002' }],
  ]);
});
