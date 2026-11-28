import { describe, it, expect, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from '../App.js';

async function signInAs(label: RegExp, path: string) {
  window.history.pushState({}, '', path);
  const view = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: label }));
  await waitFor(() => expect(window.location.pathname).toBe(path));
  return view;
}

describe('officer perk marketplace management', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('blocks non-officer members from /officer/marketplace', async () => {
    window.history.pushState({}, '', '/officer/marketplace');
    const view = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Verified member/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/home'));
    view.unmount();

    window.history.pushState({}, '', '/officer/marketplace');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Officer access only' })
    ).toBeDefined();
  });

  it('allows an officer to create a perk with an image and view it in the marketplace', async () => {
    await signInAs(/^Officer/, '/officer/marketplace');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Manage Perks' })
    ).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Add New Perk' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add new perk' });

    fireEvent.change(within(dialog).getByLabelText('Perk Name'), {
      target: { value: 'ASTRA Official Hoodie' },
    });
    fireEvent.change(within(dialog).getByLabelText('Partner Name'), {
      target: { value: 'ASTRA Merch' },
    });
    fireEvent.change(within(dialog).getByLabelText('Price (PTS)'), {
      target: { value: '180' },
    });
    fireEvent.change(within(dialog).getByLabelText('Category'), {
      target: { value: 'merch' },
    });
    fireEvent.change(
      within(dialog).getByLabelText('Image URL (or upload a file)'),
      { target: { value: 'https://cdn.example.com/hoodie.png' } }
    );
    fireEvent.change(within(dialog).getByLabelText('Description'), {
      target: { value: 'Warm fleece hoodie with embroidered logo.' },
    });
    fireEvent.change(
      within(dialog).getByLabelText('Redemption Instructions / Terms'),
      { target: { value: 'Claim at the ASTRA booth.' } }
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Perk' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add new perk' })).toBeNull()
    );
    expect(await screen.findByText(/Created “ASTRA Official Hoodie”/)).toBeDefined();

    const nav = screen.getByRole('navigation', { name: 'Portal' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Perks Marketplace' }));
    await waitFor(() => expect(window.location.pathname).toBe('/marketplace'));

    const img = (await screen.findByRole('img', {
      name: 'ASTRA Official Hoodie',
    })) as HTMLImageElement;
    expect(img.src).toBe('https://cdn.example.com/hoodie.png');
    expect(screen.getByText('180 PTS')).toBeDefined();
  });

  it('rejects unsafe image URLs during creation', async () => {
    await signInAs(/^Officer/, '/officer/marketplace');
    fireEvent.click(await screen.findByRole('button', { name: 'Add New Perk' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add new perk' });

    fireEvent.change(within(dialog).getByLabelText('Perk Name'), {
      target: { value: 'Test Perk' },
    });
    fireEvent.change(within(dialog).getByLabelText('Partner Name'), {
      target: { value: 'Test Partner' },
    });
    fireEvent.change(
      within(dialog).getByLabelText('Image URL (or upload a file)'),
      { target: { value: 'javascript:alert(1)' } }
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create Perk' }));

    expect((await within(dialog).findByRole('alert')).textContent).toContain(
      'HTTP(S) URL'
    );
  });

  it('supports uploading an image file into the perk form', async () => {
    await signInAs(/^Officer/, '/officer/marketplace');
    fireEvent.click(await screen.findByRole('button', { name: 'Add New Perk' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add new perk' });

    const fileInput = within(dialog).getByLabelText(/Upload Image/i) as HTMLInputElement;
    const pngFile = new File(['png-bytes'], 'perk.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      const preview = within(dialog).getByRole('img', { name: 'Perk preview' }) as HTMLImageElement;
      expect(preview.src).toContain('data:image/png;base64,');
    });
  });

  it('edits, deactivates, and deletes a perk via the triple-dot menu', async () => {
    await signInAs(/^Officer/, '/officer/marketplace');
    await screen.findByText('ASTRA Official Dev Sticker Pack');

    // Open triple-dot menu and click Edit
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Actions for ASTRA Official Dev Sticker Pack',
      })
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit perk' }));

    const editDialog = await screen.findByRole('dialog', { name: 'Edit perk' });
    fireEvent.change(within(editDialog).getByLabelText('Perk Name'), {
      target: { value: 'ASTRA Holographic Stickers' },
    });
    fireEvent.change(within(editDialog).getByLabelText('Price (PTS)'), {
      target: { value: '75' },
    });
    fireEvent.click(within(editDialog).getByLabelText('Active (visible in marketplace)'));
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByText(/Updated “ASTRA Holographic Stickers”/)
    ).toBeDefined();

    // Confirm inactive perk is hidden from /marketplace
    const nav = screen.getByRole('navigation', { name: 'Portal' });
    fireEvent.click(within(nav).getByRole('link', { name: 'Perks Marketplace' }));
    await waitFor(() => expect(window.location.pathname).toBe('/marketplace'));
    await screen.findByText('Campus Cafe Free Beverage');
    expect(screen.queryByText('ASTRA Holographic Stickers')).toBeNull();

    // Return to Manage Perks, open triple-dot menu, and delete it
    fireEvent.click(within(nav).getByRole('link', { name: 'Manage Perks' }));
    await waitFor(() => expect(window.location.pathname).toBe('/officer/marketplace'));
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Actions for ASTRA Holographic Stickers',
      })
    );
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete perk' }));

    const confirmDialog = await screen.findByRole('dialog', {
      name: 'Delete this perk?',
    });
    fireEvent.click(within(confirmDialog).getByRole('button', { name: 'Delete Perk' }));

    expect(
      await screen.findByText(/Deleted “ASTRA Holographic Stickers”/)
    ).toBeDefined();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'ASTRA Holographic Stickers' })
    ).toBeNull();
  });

  it('supports mass selecting perks to bulk deactivate and bulk delete', async () => {
    await signInAs(/^Officer/, '/officer/marketplace');
    await screen.findByText('ASTRA Official Dev Sticker Pack');

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Select ASTRA Official Dev Sticker Pack' })
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Select Campus Cafe Free Beverage' })
    );

    const bulkBar = await screen.findByRole('region', { name: 'Bulk perk actions' });
    expect(within(bulkBar).getByText('2 selected')).toBeDefined();

    // Bulk deactivate
    fireEvent.click(
      within(bulkBar).getByRole('button', { name: 'Deactivate selected' })
    );
    expect(await screen.findByText('Deactivated 2 perks.')).toBeDefined();

    // Re-select both and bulk delete
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Select ASTRA Official Dev Sticker Pack' })
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Select Campus Cafe Free Beverage' })
    );
    fireEvent.click(
      within(screen.getByRole('region', { name: 'Bulk perk actions' })).getByRole(
        'button',
        { name: 'Delete selected (2)' }
      )
    );

    const confirmDialog = await screen.findByRole('dialog', {
      name: 'Delete 2 perks?',
    });
    fireEvent.click(
      within(confirmDialog).getByRole('button', { name: 'Delete 2 Perks' })
    );

    expect(await screen.findByText('Deleted 2 perks.')).toBeDefined();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'ASTRA Official Dev Sticker Pack' })
    ).toBeNull();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Campus Cafe Free Beverage' })
    ).toBeNull();
  });
});
