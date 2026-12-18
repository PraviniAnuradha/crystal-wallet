import { DEMO_EMAIL, DEMO_PASSWORD, DemoWalletApi } from '@crystal/client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App';
import { WalletProvider } from '../src/state/WalletProvider';

function setup(path = '/sign-in') {
  const api = new DemoWalletApi(new Date());
  const user = userEvent.setup();
  render(
    <WalletProvider api={api}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </WalletProvider>,
  );
  return { api, user };
}

async function signInAndSetPasscode(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Email address'), DEMO_EMAIL);
  await user.type(screen.getByLabelText('Password'), DEMO_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.type(await screen.findByLabelText('New passcode'), '482917');
  await user.type(await screen.findByLabelText('Confirm passcode'), '482917');
}

describe('Crystal Wallet web', () => {
  it('shows a clear error for wrong credentials', async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText('Email address'), DEMO_EMAIL);
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The email or password is not right',
    );
  });

  it('rejects a weak passcode, then signs in to the dashboard', async () => {
    const { user } = setup();
    await user.type(await screen.findByLabelText('Email address'), DEMO_EMAIL);
    await user.type(screen.getByLabelText('Password'), DEMO_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await user.type(await screen.findByLabelText('New passcode'), '123456');
    expect(await screen.findByText('Avoid sequences such as 123456.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('New passcode'), '482917');
    await user.type(await screen.findByLabelText('Confirm passcode'), '482917');
    expect(await screen.findByRole('heading', { name: /Hello, Alex/ })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('locks and unlocks with the passcode', async () => {
    const { user } = setup();
    await signInAndSetPasscode(user);
    await screen.findByRole('heading', { name: /Hello/ });
    await user.click(screen.getByRole('button', { name: 'Lock now' }));
    await user.type(await screen.findByLabelText('Enter your passcode'), '000001');
    expect(await screen.findByText(/That passcode is not right. 4 tries left/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Enter your passcode'), '482917');
    expect(await screen.findByRole('heading', { name: /Hello/ })).toBeInTheDocument();
  });

  it('splits a supermarket payment into categories', async () => {
    const { api, user } = setup();
    await signInAndSetPasscode(user);
    await screen.findByRole('heading', { name: /Hello/ });
    let tx!: { id: string };
    api.subscribe((s) => (tx = s.transactions.find((t) => t.amountPence === -8430)!))();

    await user.click(screen.getByRole('link', { name: /Transactions/ }));
    await user.click(
      (await screen.findAllByRole('link', { name: /Meadow Superstore.*84\.30/ }))[0]!,
    );
    await user.click(await screen.findByRole('button', { name: /Split by item/ }));

    // Item 1: a jumper. Only its price is typed; the rest is worked out automatically.
    expect(screen.getByRole('button', { name: 'Save split' })).toBeDisabled();
    await user.type(screen.getByLabelText('Price (£)'), '20');
    await user.selectOptions(screen.getAllByLabelText('Category')[0]!, 'Clothing');
    expect(screen.getByText(/£64\.30 stays in Groceries/)).toBeInTheDocument();

    // Item 2: a speaker. The rest updates again with no calculator needed.
    await user.click(screen.getByRole('button', { name: /Add an item/ }));
    await user.type(screen.getAllByLabelText('Price (£)')[1]!, '10');
    await user.selectOptions(screen.getAllByLabelText('Category')[1]!, 'Entertainment');
    expect(screen.getByText(/£54\.30 stays in Groceries/)).toBeInTheDocument();

    // Over-spending is caught before saving.
    await user.clear(screen.getAllByLabelText('Price (£)')[1]!);
    await user.type(screen.getAllByLabelText('Price (£)')[1]!, '70');
    expect(screen.getByText(/cost £5\.70 more than/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save split' })).toBeDisabled();
    await user.clear(screen.getAllByLabelText('Price (£)')[1]!);
    await user.type(screen.getAllByLabelText('Price (£)')[1]!, '10');

    await user.click(screen.getByRole('button', { name: 'Save split' }));
    // The editor closes and shows the saved split.
    expect(await screen.findByRole('button', { name: /Edit split/ })).toBeInTheDocument();
    expect(within(document.body).getByText('£54.30')).toBeInTheDocument();
    let saved: { items: { category: string; amountPence: number }[]; version: number } | undefined;
    api.subscribe((s) => (saved = s.allocations.get(tx.id)))();
    expect(saved?.version).toBe(1);
    expect(saved?.items.map((i) => [i.category, i.amountPence])).toEqual([
      ['groceries', 5430],
      ['clothing', 2000],
      ['entertainment', 1000],
    ]);
  });
});
