import { Alert, App, Button, Form } from 'antd';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createReviewSchema, type CreateReviewInput } from '@sango/shared';
import { RHFTextArea } from '@/components/forms/RHFFields';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { RatingStars } from './RatingStars';
import { useCreateReviewMutation } from '../api/reviewsApi';

interface ReviewFormProps { bookingId: string; onSuccess?(): void }

export function ReviewForm({ bookingId, onSuccess }: ReviewFormProps) {
  const { message } = App.useApp();
  const { language, tx } = useLanguage();
  const form = useForm<CreateReviewInput>({ resolver: zodResolver(createReviewSchema), defaultValues: { bookingId, rating: 5, comment: '' } });
  const [create, state] = useCreateReviewMutation();
  const rating = useWatch({ control: form.control, name: 'rating' });
  const submit = form.handleSubmit(async (input) => {
    try {
      await create(input).unwrap();
      message.success(tx('Đã gửi đánh giá', 'Review submitted'));
      onSuccess?.();
      form.reset({ bookingId, rating: 5, comment: '' });
    } catch { /* API error is rendered below. */ }
  });
  return (
    <Form layout="vertical" component="form" onSubmitCapture={submit}>
      <Form.Item label={tx('Đánh giá', 'Rating')}>
        <RatingStars
          value={rating}
          onChange={(value) => form.setValue('rating', value, { shouldDirty: true, shouldValidate: true })}
        />
      </Form.Item>
      <RHFTextArea control={form.control} name="comment" label={tx('Nhận xét', 'Comment')} />
      {state.error && <Alert type="error" message={getErrorMessage(state.error, language)} />}
      <Button type="primary" htmlType="submit" loading={state.isLoading}>
        {tx('Gửi đánh giá', 'Submit review')}
      </Button>
    </Form>
  );
}
