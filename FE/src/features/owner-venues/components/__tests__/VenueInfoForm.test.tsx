import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VenueInfoForm } from '../VenueInfoForm';

describe('VenueInfoForm', () => {
  it('yêu cầu ảnh khi lưu và cho phép gắn URL từ nút Thêm ảnh', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const imageUrl = 'https://example.com/court.jpg';
    render(
      <VenueInfoForm
        initialValues={{
          name: 'Cụm Hoa Lư',
          address: '02 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP.HCM',
        }}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText('Hình ảnh sân')).toHaveTextContent('* Hình ảnh sân');
    expect(screen.getByLabelText('Tải ảnh từ máy')).not.toBeVisible();
    expect(screen.getByText(/Từ 1 đến 5 ảnh/)).toBeVisible();

    const save = screen.getByRole('button', { name: 'Lưu thông tin' });
    await user.click(save);
    expect(screen.getByRole('alert')).toHaveTextContent('Cụm sân phải có ít nhất 1 ảnh.');
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Thêm ảnh/ }));
    expect(screen.getByRole('menuitem', { name: /Tải ảnh lên/ })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /Gắn URL/ }));
    await user.type(screen.getByRole('textbox', { name: 'URL ảnh 1' }), imageUrl);
    await user.click(save);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: [imageUrl] }), []);
  }, 15_000);

  it('gửi file đã chọn cùng URL ảnh có sẵn và hiển thị ảnh sau khi lưu', async () => {
    const user = userEvent.setup();
    const existingUrl = 'https://example.com/court.jpg';
    const uploadedUrl = 'http://localhost/api/venue-images/60ab5ed1-5bbd-48ce-a70c-76e584651570';
    const onSubmit = vi.fn().mockResolvedValue([existingUrl, uploadedUrl]);
    const file = new File(['photo'], 'san-tap.png', { type: 'image/png' });
    render(
      <VenueInfoForm
        initialValues={{
          name: 'Cụm Hoa Lư',
          address: '02 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP.HCM',
          imageUrls: [existingUrl],
        }}
        onSubmit={onSubmit}
      />,
    );

    await user.upload(screen.getByLabelText('Tải ảnh từ máy'), file);
    expect(screen.getByText('san-tap.png')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Lưu thông tin/ }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ imageUrls: [existingUrl] }), [
      file,
    ]);
    await waitFor(() => expect(screen.queryByText('san-tap.png')).not.toBeInTheDocument());
    expect(screen.getByAltText('Ảnh sân 2')).toHaveAttribute('src', uploadedUrl);
  });

  it('allows a venue without the optional contact phone', async () => {
    const onSubmit = vi.fn();
    render(
      <VenueInfoForm
        initialValues={{
          name: 'Cụm Hoa Lư',
          address: '02 Đinh Tiên Hoàng',
          district: 'Quận 1',
          city: 'TP.HCM',
          imageUrls: ['https://example.com/court.jpg'],
        }}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByText('TP.HCM')).toBeVisible();
    await userEvent.setup().click(screen.getByRole('button', { name: /Lưu thông tin/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].phone).toBeNull();
    expect(onSubmit.mock.calls[0][0].city).toBe('TP.HCM');
  });
  it('tìm tỉnh thành không dấu và lưu đúng lựa chọn', async () => {
    const user = userEvent.setup();
    const handleSubmit = vi.fn();

    render(
      <VenueInfoForm
        initialValues={{
          name: 'Sân thể thao Hải Châu',
          address: '123 Trần Phú',
          district: 'Hải Châu',
          phone: '0901234567',
          cancelBeforeHours: 2,
          imageUrls: ['https://example.com/court.jpg'],
        }}
        onSubmit={handleSubmit}
      />,
    );

    const city = screen.getByRole('combobox', { name: 'Tỉnh / Thành phố' });
    await user.type(city, 'da nang');
    await user.click(await screen.findByRole('option', { name: 'Đà Nẵng' }));

    await user.click(screen.getByRole('spinbutton', { name: /Chính sách hủy đơn/ }));
    await user.keyboard('{ArrowUp}');

    const submitBtn = screen.getByRole('button', { name: /lưu thông tin/i });
    await user.click(submitBtn);

    expect(handleSubmit).toHaveBeenCalled();
    expect(handleSubmit.mock.calls[0][0]).toMatchObject({
      name: 'Sân thể thao Hải Châu',
      address: '123 Trần Phú',
      district: 'Hải Châu',
      city: 'Đà Nẵng',
      phone: '0901234567',
      cancelBeforeHours: 2.5,
    });
  });
});
