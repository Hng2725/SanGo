import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RatingStars } from '../components/RatingStars';

describe('RatingStars', () => {
  it('hiển thị số sao đánh giá không có nút tương tác', () => {
    render(<RatingStars value={3} readOnly />);
    expect(screen.getByRole('img', { name: '3 trên 5 sao' })).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  });
  it('cho phép chọn sao bằng click và bàn phím', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<RatingStars value={3} onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: '4 sao' }));
    expect(onChange).toHaveBeenCalledWith(4);
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenCalledWith(3);
  });
});
