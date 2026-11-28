import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StatusBadge, Card } from '../src/components/ui/Primitives';

describe('InsureCore UI Primitives', () => {
  it('renders StatusBadge with formatted status text', () => {
    render(<StatusBadge status="PENDING_UNDERWRITING" />);
    expect(screen.getByText('PENDING UNDERWRITING')).toBeInTheDocument();
  });

  it('renders Card children', () => {
    render(
      <Card>
        <span>Policy Coverage</span>
      </Card>
    );
    expect(screen.getByText('Policy Coverage')).toBeInTheDocument();
  });
});
