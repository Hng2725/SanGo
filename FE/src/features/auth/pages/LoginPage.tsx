import { Alert, Button, Collapse, Form } from 'antd';
import { LockOutlined, MailOutlined } from '@ant-design/icons';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { loginSchema, type LoginInput, type Role } from '@sango/shared';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { RHFInput, RHFPassword } from '@/components/forms/RHFFields';
import { useLoginMutation } from '../api/authApi';
import { credentialsReceived, selectSignedOutManually } from '../model/authSlice';

function returnPath(redirect: string | null, role: Role) {
  if (!redirect?.startsWith('/') || redirect.startsWith('//')) return '/';
  const target = new URL(redirect, window.location.origin);
  if (target.origin !== window.location.origin) return '/';

  const [, area, section] = target.pathname.toLowerCase().split('/');
  if (area === 'admin' && role !== 'ADMIN') return '/';
  if (area === 'owner' && role !== 'OWNER') return '/';
  if ((area === 'booking' || (area === 'me' && section !== 'profile')) && role !== 'CUSTOMER') return '/';
  return target.pathname + target.search + target.hash;
}
export default function LoginPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Đăng nhập', 'Sign in'));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const dispatch = useAppDispatch();
  const signedOutManually = useAppSelector(selectSignedOutManually);
  const { control, handleSubmit, setValue } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const [login, { isLoading, error }] = useLoginMutation();
  const submit = handleSubmit(async (values) => {
    try {
      const result = await login(values).unwrap();
      dispatch(credentialsReceived(result));
      const destination = signedOutManually ? '/' : returnPath(params.get('redirect'), result.user.role);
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
        {error && <Alert type="error" showIcon message={message} />}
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
        <Button type="primary" htmlType="submit" block size="large" loading={isLoading}>
          {tx('Đăng nhập', 'Sign in')}
        </Button>
      </Form>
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
