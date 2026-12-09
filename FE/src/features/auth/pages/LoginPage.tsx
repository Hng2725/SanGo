import { useState } from 'react';
import { Alert, Button, Collapse, Form } from 'antd';
import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { loginSchema, type LoginInput, type OwnerStatus, type Role } from '@sango/shared';
import { useAppDispatch } from '@/app/hooks';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { RHFInput, RHFPassword } from '@/components/forms/RHFFields';
import { useLoginMutation } from '../api/authApi';
import { ForgotPasswordModal } from '../components/ForgotPasswordModal';
import { credentialsReceived } from '../model/authSlice';

function defaultHomePath(role: Role, ownerStatus?: OwnerStatus) {
  if (role === 'ADMIN') return '/admin';
  if (role === 'OWNER') return ownerStatus === 'APPROVED' ? '/owner' : '/owner/pending';
  return '/';
}

function returnPath(redirect: string | null, role: Role, ownerStatus?: OwnerStatus) {
  const fallback = defaultHomePath(role, ownerStatus);
  if (role === 'OWNER' && ownerStatus !== 'APPROVED') return '/owner/pending';
  if (!redirect?.startsWith('/') || redirect.startsWith('//')) return fallback;
  let target: URL;
  try {
    target = new URL(redirect, window.location.origin);
  } catch {
    return fallback;
  }
  if (target.origin !== window.location.origin) return fallback;

  const [, area, section] = target.pathname.toLowerCase().split('/');
  if (['login', 'register', '403'].includes(area)) return fallback;
  if (area === 'admin' && role !== 'ADMIN') return fallback;
  if (area === 'owner' && role !== 'OWNER') return fallback;
  if ((area === 'booking' || (area === 'me' && section !== 'profile')) && role !== 'CUSTOMER') {
    return fallback;
  }
  return target.pathname + target.search + target.hash;
}
export default function LoginPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Đăng nhập', 'Sign in'));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const dispatch = useAppDispatch();
  const [forgotOpen, setForgotOpen] = useState(false);
  const { control, handleSubmit, setValue, getValues } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const [login, { isLoading, error }] = useLoginMutation();
  const submit = handleSubmit(async (values) => {
    try {
      const result = await login(values).unwrap();
      dispatch(credentialsReceived(result));
      const destination = returnPath(
        params.get('redirect'),
        result.user.role,
        result.user.ownerStatus,
      );
      navigate(destination, { replace: true, viewTransition: true });
    } catch {
      /* error rendered below */
    }
  });
  const code = getErrorCode(error);
  const message =
    code === 'INVALID_CREDENTIALS'
      ? tx(
          'Email hoặc mật khẩu chưa đúng. Kiểm tra lại rồi thử lần nữa.',
          'Incorrect email or password. Please check and try again.',
        )
      : code === 'ACCOUNT_LOCKED'
        ? tx(
            'Tài khoản này đang bị khóa. Liên hệ quản trị viên để được mở khóa.',
            'This account is locked. Contact an administrator to unlock it.',
          )
        : getErrorMessage(error, language);
  return (
    <>
      <h1>{tx('Đăng nhập', 'Sign in')}</h1>
      <p>
        {tx('Chưa có tài khoản?', "Don't have an account?")}{' '}
        <Link to="/register" viewTransition>
          {tx('Đăng ký', 'Register')}
        </Link>
      </p>
      <Form
        layout="vertical"
        component="form"
        requiredMark={false}
        onSubmitCapture={submit}
        className="auth-form"
      >
        {error && <Alert type="error" showIcon title={message} />}
        <RHFInput
          control={control}
          name="email"
          label="Email"
          placeholder={tx('ten@email.com', 'name@email.com')}
          autoComplete="email"
          prefix={<MailOutlined />}
        />
        <RHFPassword
          control={control}
          name="password"
          label={tx('Mật khẩu', 'Password')}
          autoComplete="current-password"
          prefix={<LockOutlined />}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 0 }}
            onClick={() => setForgotOpen(true)}
          >
            {tx('Quên mật khẩu?', 'Forgot password?')}
          </Button>
        </div>
        <Button type="primary" htmlType="submit" block size="large" loading={isLoading}>
          {tx('Đăng nhập', 'Sign in')}
        </Button>
      </Form>
      <ForgotPasswordModal
        open={forgotOpen}
        initialEmail={getValues('email')}
        onClose={() => setForgotOpen(false)}
        onPasswordReset={(email) => {
          setValue('email', email);
          setValue('password', '');
        }}
      />
      {import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true' && (
        <Collapse
          className="demo-accounts"
          size="small"
          items={[
            {
              key: 'demo',
              label: tx('Dùng tài khoản demo', 'Use a demo account'),
              children: (
                <div className="demo-list">
                  {[
                    {
                      label: tx('Khách đặt sân', 'Customer'),
                      email: 'customer@sango.vn',
                      password: 'Customer@123',
                    },
                    {
                      label: tx('Chủ sân', 'Venue owner'),
                      email: 'owner@sango.vn',
                      password: 'Owner@123',
                    },
                    {
                      label: tx('Quản trị viên', 'Administrator'),
                      email: 'admin@sango.vn',
                      password: 'Admin@123',
                    },
                  ].map((item) => (
                    <Button
                      key={item.email}
                      type="text"
                      onClick={() => {
                        setValue('email', item.email);
                        setValue('password', item.password);
                      }}
                    >
                      {item.label}
                      <small>{item.email}</small>
                    </Button>
                  ))}
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  );
}
