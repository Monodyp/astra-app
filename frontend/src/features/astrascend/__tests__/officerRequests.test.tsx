import { describe, it, expect, beforeEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import { App } from '../../../App.js';

async function signInAs(label: RegExp, path: string) {
  window.history.pushState({}, '', path);
  const view = render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: label }));
  await waitFor(() => expect(window.location.pathname).toBe(path));
  return view;
}

describe('ASTRAscend officer requests page', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('routes an officer from dashboard ASTRAscend Console CTA to /astrascend/officer and links cleanly between public site, Console, and ASTRA App', async () => {
    await signInAs(/^Officer/, '/home');
    const header = screen.getByRole('banner');
    const cta = within(header).getByRole('link', { name: 'ASTRAscend Console' });
    expect(cta.getAttribute('href')).toBe('/astrascend/officer');

    fireEvent.click(cta);
    await waitFor(() =>
      expect(window.location.pathname).toBe('/astrascend/officer')
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'ASTRAscend Requests' })
    ).toBeDefined();
    expect(document.querySelector('.astrascend')).not.toBeNull();
    expect(screen.getByText('Engineering Week Registration Portal')).toBeDefined();

    const consoleHeader = screen.getByRole('banner');
    expect(within(consoleHeader).getByText('ASTRAscend Console')).toBeDefined();
    const logoLink = within(consoleHeader).getByRole('link', {
      name: 'ASTRAscend home',
    });
    expect(logoLink.getAttribute('href')).toBe('/astrascend');
    expect(
      within(consoleHeader)
        .getByRole('link', { name: 'Public Site' })
        .getAttribute('href')
    ).toBe('/astrascend');
    expect(
      within(consoleHeader)
        .getByRole('link', { name: 'ASTRA App' })
        .getAttribute('href')
    ).toBe('/home');
    expect(
      within(consoleHeader).queryByRole('link', { name: 'Start a request' })
    ).toBeNull();

    // Clicking ASTRA Developers logo goes back to the public ASTRAscend site
    fireEvent.click(logoLink);
    await waitFor(() =>
      expect(window.location.pathname).toBe('/astrascend')
    );
    const publicHeader = screen.getByRole('banner');
    expect(
      within(publicHeader)
        .getByRole('link', { name: 'ASTRA App' })
        .getAttribute('href')
    ).toBe('/home');
    const consoleNavLink = within(publicHeader).getByRole('link', {
      name: 'Console',
    });
    expect(consoleNavLink.getAttribute('href')).toBe('/astrascend/officer');
    expect(
      within(publicHeader).getByRole('link', { name: 'Start a request' })
    ).toBeDefined();

    // Officer can jump back to Console from the public nav
    fireEvent.click(consoleNavLink);
    await waitFor(() =>
      expect(window.location.pathname).toBe('/astrascend/officer')
    );
  });

  it('keeps members on public /astrascend with ASTRA App link and blocks /astrascend/officer', async () => {
    const view = await signInAs(/Verified member/, '/home');
    const header = screen.getByRole('banner');
    const memberLink = within(header).getByRole('link', { name: 'ASTRAscend' });
    expect(memberLink.getAttribute('href')).toBe('/astrascend');

    fireEvent.click(memberLink);
    await waitFor(() =>
      expect(window.location.pathname).toBe('/astrascend')
    );
    const publicHeader = screen.getByRole('banner');
    expect(
      within(publicHeader)
        .getByRole('link', { name: 'ASTRA App' })
        .getAttribute('href')
    ).toBe('/home');
    expect(
      within(publicHeader).queryByRole('link', { name: 'Console' })
    ).toBeNull();
    view.unmount();

    window.history.pushState({}, '', '/astrascend/officer');
    render(<App />);
    expect(
      await screen.findByRole('heading', { name: 'Officer access only' })
    ).toBeDefined();
  });

  it('filters requests, expands details, and updates request status', async () => {
    await signInAs(/^Officer/, '/astrascend/officer');
    await screen.findByText('Engineering Week Registration Portal');
    expect(screen.queryByLabelText('Filter by service')).toBeNull();

    // Filter by clicking category card
    const channels = screen.getByRole('region', {
      name: 'ASTRAscend service channels',
    });
    fireEvent.click(within(channels).getByRole('button', { name: /UPSHIFT/i }));
    expect(screen.queryByText('Engineering Week Registration Portal')).toBeNull();
    expect(screen.getByText('TypeScript & Full-Stack Testing')).toBeDefined();
    expect(screen.getByText('Workshop')).toBeDefined();
    expect(screen.getByText('Beginner')).toBeDefined();
    expect(screen.getByText('In person')).toBeDefined();

    // Expand request details -> mirrors /astrascend/request form structure and labels
    fireEvent.click(screen.getByRole('button', { name: /View details/i }));
    expect(screen.getByText('Tell us what you need')).toBeDefined();
    expect(
      screen.getByText('What type of learning support are you looking for?')
    ).toBeDefined();
    expect(screen.getByText('What do you hope to accomplish?')).toBeDefined();
    expect(screen.getByText('Who will participate?')).toBeDefined();
    expect(screen.getByText('60 students')).toBeDefined();

    // Update status
    fireEvent.change(screen.getByLabelText('Status for ASC-2026-000002'), {
      target: { value: 'approved' },
    });
    expect(
      await screen.findByText('ASC-2026-000002 updated to Approved.')
    ).toBeDefined();
  });

  it('switches between the four ASTRAscend control-center category cards and clears filters cleanly', async () => {
    await signInAs(/^Officer/, '/astrascend/officer');
    await screen.findByText('Engineering Week Registration Portal');

    expect(
      screen.getByRole('heading', { level: 2, name: 'Requests' })
    ).toBeDefined();

    const channels = screen.getByRole('region', {
      name: 'ASTRAscend service channels',
    });

    const makeformCard = within(channels).getByRole('button', { name: /MAKEFORM/i });
    const upshiftCard = within(channels).getByRole('button', { name: /UPSHIFT/i });
    const linkupCard = within(channels).getByRole('button', { name: /LINKUP/i });
    const reignCard = within(channels).getByRole('button', { name: /REIGN/i });

    expect(within(makeformCard).getByText('Build & Innovate')).toBeDefined();
    expect(within(upshiftCard).getByText('Learn & Launch')).toBeDefined();
    expect(within(linkupCard).getByText('Connect & Collaborate')).toBeDefined();
    expect(within(reignCard).getByText('Explore & Excel')).toBeDefined();

    fireEvent.click(upshiftCard);
    expect(upshiftCard.getAttribute('aria-pressed')).toBe('true');
    expect(within(upshiftCard).queryByText('FILTERED')).toBeNull();
    expect(screen.queryByText('Engineering Week Registration Portal')).toBeNull();
    expect(screen.getByText('TypeScript & Full-Stack Testing')).toBeDefined();

    fireEvent.change(screen.getByLabelText('Search service requests'), {
      target: { value: 'TypeScript' },
    });
    fireEvent.change(screen.getByLabelText('Filter by status'), {
      target: { value: 'pending' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(upshiftCard.getAttribute('aria-pressed')).toBe('false');
    expect(
      (screen.getByLabelText('Search service requests') as HTMLInputElement).value
    ).toBe('');
    expect(
      (screen.getByLabelText('Filter by status') as HTMLSelectElement).value
    ).toBe('all');
    expect(screen.getByText('Engineering Week Registration Portal')).toBeDefined();
  });

  it('supports guided workflow steps, Gmail compose outreach, officer notes, archiving, restoring, and permanent deletion', async () => {
    await signInAs(/^Officer/, '/astrascend/officer');
    await screen.findByText('Engineering Week Registration Portal');

    // Filter to MAKEFORM (ASC-2026-000001, pending) and open details
    const channels = screen.getByRole('region', {
      name: 'ASTRAscend service channels',
    });
    fireEvent.click(within(channels).getByRole('button', { name: /MAKEFORM/i }));
    fireEvent.click(screen.getByRole('button', { name: /View details/i }));

    // Verify status-aware Gmail compose link matching ?view=cm&fs=1&to=...&su=...&body=...
    const mailLink = screen.getByRole('link', { name: 'Email in Gmail' });
    expect(mailLink.getAttribute('target')).toBe('_blank');
    expect(mailLink.getAttribute('rel')).toBe('noopener');
    expect(screen.queryByRole('link', { name: 'Mail app' })).toBeNull();
    const href = mailLink.getAttribute('href') ?? '';
    expect(href).toContain('to=arielle.mendoza@g.batstate-u.edu.ph');
    expect(href).toContain('%20');
    const gmailUrl = new URL(href);
    expect(`${gmailUrl.origin}${gmailUrl.pathname}`).toBe(
      'https://mail.google.com/mail/'
    );
    expect(gmailUrl.searchParams.get('view')).toBe('cm');
    expect(gmailUrl.searchParams.get('fs')).toBe('1');
    expect(gmailUrl.searchParams.get('to')).toBe(
      'arielle.mendoza@g.batstate-u.edu.ph'
    );
    expect(gmailUrl.searchParams.get('su')).toContain('ASC-2026-000001');
    expect(gmailUrl.searchParams.get('body')).toContain('ASC-2026-000001');

    // Advance via guided CTA: Start Review -> In Review
    fireEvent.click(screen.getByRole('button', { name: 'Start Review' }));
    expect(
      await screen.findByText('ASC-2026-000001 updated to In Review.')
    ).toBeDefined();
    expect(screen.getByRole('button', { name: 'Approve Request' })).toBeDefined();

    // Save assigned lead and internal notes
    fireEvent.change(screen.getByLabelText('Assigned lead for ASC-2026-000001'), {
      target: { value: 'Officer Reyes' },
    });
    fireEvent.change(screen.getByLabelText('Officer notes for ASC-2026-000001'), {
      target: { value: 'Meet student council officers on Friday.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save notes' }));
    expect(
      await screen.findByText('Saved officer notes for ASC-2026-000001.')
    ).toBeDefined();
    expect(screen.getByText('Officer Reyes')).toBeDefined();

    // Archive request -> leaves Active queue, appears in Archived queue
    fireEvent.click(screen.getByRole('button', { name: 'Archive' }));
    expect(
      await screen.findByText('ASC-2026-000001 moved to archive.')
    ).toBeDefined();
    expect(screen.queryByText('Engineering Week Registration Portal')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Archived (1)' }));
    expect(
      await screen.findByText('Engineering Week Registration Portal')
    ).toBeDefined();

    // Delete permanently opens confirmation modal; confirm removes it completely
    fireEvent.click(screen.getByRole('button', { name: /View details/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Delete ASC-2026-000001 permanently?')
    ).toBeDefined();
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Confirm delete' })
    );
    expect(
      await screen.findByText('ASC-2026-000001 permanently deleted.')
    ).toBeDefined();
    expect(screen.getByText('No archived requests')).toBeDefined();
  });
});
