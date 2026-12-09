import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Form, Modal } from 'antd';
import { KeyOutlined, LockOutlined, MailOutlined } from '@ant-design/icons';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  type ForgotPasswordInput,
  type ResetPasswordInput,
} from '@sango/shared';
import { getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { RHFInput, RHFPassword } from '@/components/forms/RHFFields';
import { PasswordRequirements } from '@/components/forms/PasswordRequirements';
import { useForgotPasswordMutation, useResetPasswordMutation } from '../api/authApi';

interface ForgotPasswordModalProps {
  open: boolean;
  initialEmail?: string;
  onClose: () => void;
  onPasswordReset?: (email: string) => void;
}

export function ForgotPasswordModal({
  open,
  initialEmail = '',
  onClose,
  onPasswordReset,
}: ForgotPasswordModalProps) {
  const { language, tx } = useLanguage();
  const { message } = App.useApp();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [requestedNotice, setRequestedNotice] = useState<string | null>(null);
  const [requestReset, requestState] = useForgotPasswordMutation();
  const [confirmReset, resetState] = useResetPasswordMutation();
  const { reset: resetForgotState } = requestState;
  const { reset: resetConfirmState } = resetState;

  const requestForm = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: initialEmail },
  });
  const resetForm = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { email: initialEmail, token: '', newPassword: '' },
  });
  const { reset: resetRequestForm } = requestForm;
  const { reset: resetConfirmForm } = resetForm;
  const newPassword = useWatch({ control: resetForm.control, name: 'newPassword' });

  const wasOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    resetForgotState();
    resetConfirmState();
    resetRequestForm({ email: initialEmail });
    resetConfirmForm({ email: initialEmail, token: '', newPassword: '' });
    queueMicrotask(() => {
      setStep('request');
      setRequestedNotice(null);
    });
  }, [
    initialEmail,
    open,
    resetConfirmForm,
    resetConfirmState,
    resetForgotState,
    resetRequestForm,
  ]);

  const submitForgotRequest = requestForm.handleSubmit(async (values) => {
    try {
      const response = await requestReset(values).unwrap();
      const devToken = response?.resetToken ?? '';
      resetForm.reset({
        email: values.email,
        token: devToken,
        newPassword: '',
      });
      setRequestedNotice(
        devToken
          ? tx(
              'Đã tạo mã đặt lại mật khẩu. Mã đã được điền sẵn bên dưới để bạn tiếp tục.',
              'Reset token generated and pre-filled below so you can continue.',
            )
          : tx(
              'Nếu email tồn tại trong hệ thống, mã đặt lại mật khẩu đã được gửi tới hộp thư của bạn.',
              'If this email is registered, a password reset code has been sent to your inbox.',
            ),
      );
      setStep('reset');
    } catch {
      /* error rendered via Alert */
    }
  });

  const submitPasswordReset = resetForm.handleSubmit(async (values) => {
    try {
      await confirmReset(values).unwrap();
      message.success(
        tx(
          'Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.',
          'Password reset. Sign in with your new password.',
        ),
      );
      onPasswordReset?.(values.email);
      onClose();
    } catch {
      /* error rendered via Alert */
    }
  });

  const openResetStepManually = () => {
    const email = requestForm.getValues('email');
    resetForm.setValue('email', email);
    setRequestedNotice(null);
    resetState.reset();
    setStep('reset');
  };

  const returnToRequestStep = () => {
    requestForm.setValue('email', resetForm.getValues('email'));
    requestState.reset();
    setStep('request');
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      title={
        step === 'request'
          ? tx('Quên mật khẩu', 'Forgot password')
          : tx('Đặt lại mật khẩu', 'Reset password')
      }
      destroyOnHidden
    >
      {step === 'request' ? (
        <Form
          layout="vertical"
          component="form"
          requiredMark={false}
          onSubmitCapture={submitForgotRequest}
        >
          <p>
            {tx(
              'Nhập email đã đăng ký để nhận mã đặt lại mật khẩu.',
              'Enter your registered email address to receive a password reset code.',
            )}
          </p>
          {requestState.error && (
            <Form.Item>
              <Alert
                type="error"
                showIcon
                title={getErrorMessage(requestState.error, language)}
              />
            </Form.Item>
          )}
          <RHFInput
            control={requestForm.control}
            name="email"
            id="forgot-password-email"
            label="Email"
            placeholder={tx('ten@email.com', 'name@email.com')}
            autoComplete="email"
            prefix={<MailOutlined />}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Button type="primary" htmlType="submit" block loading={requestState.isLoading}>
              {tx('Gửi yêu cầu', 'Send reset code')}
            </Button>
            <Button type="link" block onClick={openResetStepManually}>
              {tx('Đã có mã đặt lại mật khẩu?', 'Already have a reset code?')}
            </Button>
          </div>
        </Form>
      ) : (
        <Form
          layout="vertical"
          component="form"
          requiredMark={false}
          onSubmitCapture={submitPasswordReset}
        >
          {requestedNotice && (
            <Form.Item>
              <Alert type="info" showIcon title={requestedNotice} />
            </Form.Item>
          )}
          {resetState.error && (
            <Form.Item>
              <Alert
                type="error"
                showIcon
                title={getErrorMessage(resetState.error, language)}
              />
            </Form.Item>
          )}
          <RHFInput
            control={resetForm.control}
            name="email"
            id="reset-password-email"
            label="Email"
            placeholder={tx('ten@email.com', 'name@email.com')}
            autoComplete="email"
            prefix={<MailOutlined />}
          />
          <RHFInput
            control={resetForm.control}
            name="token"
            id="reset-password-token"
            label={tx('Mã đặt lại mật khẩu', 'Reset code')}
            placeholder={tx('Nhập mã từ email', 'Enter the code from your email')}
            autoComplete="one-time-code"
            prefix={<KeyOutlined />}
          />
          <RHFPassword
            control={resetForm.control}
            name="newPassword"
            id="reset-password-new"
            label={tx('Mật khẩu mới', 'New password')}
            autoComplete="new-password"
            prefix={<LockOutlined />}
          />
          <PasswordRequirements password={newPassword} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Button type="primary" htmlType="submit" block loading={resetState.isLoading}>
              {tx('Đặt lại mật khẩu', 'Reset password')}
            </Button>
            <Button type="link" block onClick={returnToRequestStep}>
              {tx('Gửi lại mã mới', 'Request a new code')}
            </Button>
          </div>
        </Form>
      )}
    </Modal>
  );
}