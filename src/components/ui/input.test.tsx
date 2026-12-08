import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field } from './field';
import { Input } from './input';

describe('Field + Input', () => {
  it('associates the label, hint and error with the input', () => {
    render(
      <Field label="Email" hint="Never shared." error="Enter an email address.">
        <Input />
      </Field>,
    );

    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby') ?? '';
    const ids = describedBy.split(' ').filter(Boolean);
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
    expect(screen.getByText('Enter an email address.')).toHaveAttribute('role', 'alert');
  });

  it('supports a standalone input with explicit aria props', () => {
    render(<Input aria-label="Title" aria-describedby="hint-id" />);
    const input = screen.getByLabelText('Title');
    expect(input).toHaveAttribute('aria-describedby', 'hint-id');
    expect(input).not.toHaveAttribute('aria-invalid');
  });
});
