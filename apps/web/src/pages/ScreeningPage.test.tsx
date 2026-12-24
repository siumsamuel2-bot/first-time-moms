import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ScreeningPage } from './ScreeningPage';

vi.mock('@/lib/api', () => ({
  publicApi: {
    submitScreening: vi.fn().mockResolvedValue({
      fwId: 'FW-WL-001',
      consented: true,
      eligible: false,
      disqualified: true,
      holdQueue: false,
      manualReview: false,
      safetyFlag: false,
      safetyPanelShown: false,
      disqualifyReason: 'This study is for first-time parents.',
    } as any),
  },
  ApiError: class ApiError extends Error {
    constructor(public status: number, public code: string, message: string) {
      super(message);
      this.name = 'ApiError';
    }
  },
}));

const selectRadio = (name: string) => {
  fireEvent.click(screen.getByRole('radio', { name }));
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ScreeningPage', () => {
  it('renders the consent screen first', () => {
    render(<ScreeningPage />);
    expect(screen.getByText(/Firstweeks research study screener/i)).toBeInTheDocument();
    expect(screen.getByText(/agree to be contacted about this research study/i)).toBeInTheDocument();
  });

  it('renders ineligible close for Q1=no after submission', async () => {
    render(<ScreeningPage />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    selectRadio('No');
    const submitBtn = screen.getByRole('button', { name: /Submit screener/i });
    fireEvent.click(submitBtn);
    await waitFor(() =>
      expect(screen.getByText(/first-time parents/i)).toBeInTheDocument()
    );
  });

  it('renders crisis resources on every close screen', async () => {
    render(<ScreeningPage />);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    selectRadio('No');
    const submitBtn = screen.getByRole('button', { name: /Submit screener/i });
    fireEvent.click(submitBtn);
    await waitFor(() =>
      expect(screen.getByText(/988 — Suicide & Crisis Lifeline/i)).toBeInTheDocument()
    );
  });
});
