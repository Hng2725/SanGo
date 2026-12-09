import { useMemo } from 'react';
import { Alert, App, Avatar, Button, Form, Input } from 'antd';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  changePasswordSchema,
  isApiErrorBody,
  updateProfileSchema,
  type UpdateProfileInput,
  type ValidationIssue,
} from '@sango/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { getOwnerStatusLabel, getRoleLabel } from '@/common/i18n/labels';
import { PageHeader } from '@/components/layout/PageHeader';
import { Section } from '@/components/layout/Section';
import { RHFInput, RHFPassword } from '@/components/forms/RHFFields';
import { PasswordRequirements } from '@/components/forms/PasswordRequirements';
import { StatusDot } from '@/components/feedback/StatusDot';
import { selectCurrentUser, userUpdated } from '@/features/auth/model/authSlice';
import { useChangePasswordMutation, useUpdateProfileMutation } from '../api/profileApi';

function extractValidationIssues(error: unknown): ValidationIssue[] {
  const body = isApiErrorBody(error)
    ? error
    : typeof error === 'object' && error !== null && 'data' in error && isApiErrorBody(error.data)
      ? error.data
      : null;
  if (!body || !Array.isArray(body.details)) return [];
  return body.details.filter(
    (item): item is ValidationIssue =>
      typeof item === 'object' &&
      item !== null &&
      'path' in item &&
      'message' in item &&
      typeof item.path === 'string' &&
      typeof item.message === 'string',
  );
}

function createPasswordFormSchema(requiredMessage: string, mismatchMessage: string) {
  return changePasswordSchema
    .extend({ confirmPassword: z.string().min(1, requiredMessage) })
    .refine((value) => value.newPassword === value.confirmPassword, {
      path: ['confirmPassword'],
      message: mismatchMessage,
    });
}
type PasswordFormInput = z.infer<ReturnType<typeof createPasswordFormSchema>>;

export default function ProfilePage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Hồ sơ', 'Profile'));
  const user = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const { message } = App.useApp();
  const passwordFormSchema = useMemo(
    () =>
      createPasswordFormSchema(
        tx('Vui lòng nhập lại mật khẩu', 'Please confirm your password'),
        tx('Mật khẩu nhập lại không khớp', 'Passwords do not match'),
      ),
    [tx],
  );
  const profile = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    values: { fullName: user?.fullName ?? '', phone: user?.phone ?? '' },
  });
  const password = useForm<PasswordFormInput>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });
  const [update, updateState] = useUpdateProfileMutation();
  const [change, changeState] = useChangePasswordMutation();
  const newPassword = useWatch({ control: password.control, name: 'newPassword' });

  const saveProfile = profile.handleSubmit(async (input) => {
    try {
      const updated = await update({ ...input, phone: input.phone || null }).unwrap();
      dispatch(userUpdated(updated));
      profile.reset({ fullName: updated.fullName, phone: updated.phone });
      message.success(tx('Đã lưu thay đổi', 'Changes saved'));
    } catch {
      // The API error is displayed beside the form.
    }
  });
  const savePassword = password.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await change({ currentPassword, newPassword }).unwrap();
      password.reset();
      message.success(tx('Đã đổi mật khẩu', 'Password changed'));
    } catch (error) {
      if (getErrorCode(error) === 'VALIDATION_ERROR') {
        for (const issue of extractValidationIssues(error)) {
          if (issue.path === 'currentPassword') {
            password.setError('currentPassword', {
              message:
                language === 'en'
                  ? 'Current password is incorrect.'
                  : issue.message || 'Mật khẩu hiện tại chưa đúng.',
            });
          } else if (issue.path === 'newPassword') {
            password.setError('newPassword', {
              message:
                language === 'en'
                  ? getErrorMessage(error, 'en')
                  : issue.message || 'Mật khẩu mới chưa hợp lệ.',
            });
          }
        }
      }
    }
  });

  const hasPasswordFieldError =
    getErrorCode(changeState.error) === 'VALIDATION_ERROR' &&
    extractValidationIssues(changeState.error).some(
      (issue) => issue.path === 'currentPassword' || issue.path === 'newPassword',
    );

  if (!user) return null;
  return (
    <>
      <PageHeader title={tx('Hồ sơ', 'Profile')} />
      <div className="profile-grid">
        <Section className="profile-summary">
          <Avatar size={64} className={`role-avatar role-avatar-${user.role.toLowerCase()}`}>
            {user.fullName.slice(0, 1)}
          </Avatar>
          <h2>{user.fullName}</h2>
          <p>{getRoleLabel(user.role, language)}</p>
          <p>{user.email}</p>
          <p>
            {tx('Tham gia', 'Joined')}{' '}
            {new Intl.DateTimeFormat('en-GB', { month: '2-digit', year: 'numeric' }).format(
              new Date(user.createdAt),
            )}
          </p>
          {user.role === 'OWNER' && (
            <StatusDot
              label={getOwnerStatusLabel(user.ownerStatus, language)}
              tone={
                user.ownerStatus === 'APPROVED'
                  ? 'success'
                  : user.ownerStatus === 'PENDING'
                    ? 'warning'
                    : 'error'
              }
            />
          )}
        </Section>
        <div className="profile-forms">
          <Section title={tx('Thông tin cá nhân', 'Personal information')}>
            <Form layout="vertical" component="form" onSubmitCapture={saveProfile}>
              <RHFInput
                control={profile.control}
                name="fullName"
                label={tx('Họ và tên', 'Full name')}
              />
              <Form.Item label="Email">
                <Input value={user.email} disabled readOnly />
                <small>
                  {tx(
                    'Email dùng để đăng nhập, không thể thay đổi.',
                    'Email is used to sign in and cannot be changed.',
                  )}
                </small>
              </Form.Item>
              <RHFInput
                control={profile.control}
                name="phone"
                label={tx('Số điện thoại', 'Phone number')}
              />
              {updateState.error && (
                <Alert type="error" title={getErrorMessage(updateState.error, language)} />
              )}
              <Button
                type="primary"
                htmlType="submit"
                disabled={!profile.formState.isDirty}
                loading={updateState.isLoading}
              >
                {tx('Lưu thay đổi', 'Save changes')}
              </Button>
            </Form>
          </Section>
          <Section title={tx('Đổi mật khẩu', 'Change password')}>
            <Form layout="vertical" component="form" onSubmitCapture={savePassword}>
              <RHFPassword
                control={password.control}
                name="currentPassword"
                label={tx('Mật khẩu hiện tại', 'Current password')}
              />
              <RHFPassword
                control={password.control}
                name="newPassword"
                label={tx('Mật khẩu mới', 'New password')}
              />
              <PasswordRequirements password={newPassword} className="profile-password-hints" />
              <RHFPassword
                control={password.control}
                name="confirmPassword"
                label={tx('Nhập lại mật khẩu', 'Confirm password')}
              />
              {changeState.error && !hasPasswordFieldError && (
                <Alert type="error" title={getErrorMessage(changeState.error, language)} />
              )}
              <Button type="primary" htmlType="submit" loading={changeState.isLoading}>
                {tx('Đổi mật khẩu', 'Change password')}
              </Button>
            </Form>
          </Section>
        </div>
      </div>
    </>
  );
}
