import { Alert, App, Button, Form, Radio } from 'antd';
import { CalendarOutlined, CheckCircleOutlined, ShopOutlined } from '@ant-design/icons';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { registerSchema, type RegisterInput } from '@sango/shared';
import { useAppDispatch } from '@/app/hooks';
import { getErrorCode, getErrorMessage } from '@/common/api/errors';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { useDocumentTitle } from '@/common/hooks/useDocumentTitle';
import { RHFInput, RHFPassword } from '@/components/forms/RHFFields';
import { PasswordRequirements } from '@/components/forms/PasswordRequirements';
import { useRegisterMutation } from '../api/authApi';
import { credentialsReceived } from '../model/authSlice';
export default function RegisterPage() {
  const { language, tx } = useLanguage();
  useDocumentTitle(tx('Tạo tài khoản', 'Create account'));
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { message } = App.useApp();
  const { control, handleSubmit, setValue, setError } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      password: '',
      confirmPassword: '',
      fullName: '',
      role: params.get('role') === 'OWNER' ? 'OWNER' : 'CUSTOMER',
    },
  });
  const role = useWatch({ control, name: 'role' });
  const password = useWatch({ control, name: 'password' });
  const [register, { isLoading, error }] = useRegisterMutation();
  const submit = handleSubmit(async (values) => {
    try {
      const result = await register(values).unwrap();
      dispatch(credentialsReceived(result));
      if (result.user.role === 'CUSTOMER') {
        message.success(tx('Đã tạo tài khoản', 'Account created'));
      }
      navigate(result.user.role === 'OWNER' ? '/owner/pending' : '/', {
        replace: true,
        viewTransition: true,
      });
    } catch (failure) {
      if (getErrorCode(failure) === 'EMAIL_TAKEN')
        setError('email', {
          message: tx(
            'Email này đã được đăng ký. Đăng nhập hoặc dùng email khác.',
            'This email is already registered. Sign in or use another email.',
          ),
        });
    }
  });
  return (
    <>
      <h1>{tx('Tạo tài khoản', 'Create account')}</h1>
      <p>
        {tx('Đã có tài khoản?', 'Already have an account?')}{' '}
        <Link to="/login" viewTransition>
          {tx('Đăng nhập', 'Sign in')}
        </Link>
      </p>
      <Form
        layout="vertical"
        component="form"
        requiredMark={false}
        onSubmitCapture={submit}
        className="auth-form register-form"
      >
        <Form.Item label={tx('Bạn dùng SanGo để', 'How will you use SanGo?')}>
          <Radio.Group
            value={role}
            onChange={(event) => setValue('role', event.target.value as RegisterInput['role'])}
            className="role-options"
          >
            <Radio.Button value="CUSTOMER">
              <span className="role-option-icon">
                <CalendarOutlined />
              </span>
              <CheckCircleOutlined className="role-option-check" />
              <strong>{tx('Đặt sân', 'Book courts')}</strong>
              <small>
                {tx(
                  'Tìm sân trống và đặt theo giờ.',
                  'Find available courts and book by the hour.',
                )}
              </small>
            </Radio.Button>
            <Radio.Button value="OWNER">
              <span className="role-option-icon">
                <ShopOutlined />
              </span>
              <CheckCircleOutlined className="role-option-check" />
              <strong>{tx('Cho thuê sân', 'List a venue')}</strong>
              <small>
                {tx(
                  'Đăng cụm sân, quản lý lịch và doanh thu.',
                  'Publish your venue, manage schedules and revenue.',
                )}
              </small>
            </Radio.Button>
          </Radio.Group>
        </Form.Item>
        {role === 'OWNER' && (
          <Alert
            type="info"
            showIcon
            message={tx(
              'Tài khoản chủ sân cần quản trị viên duyệt trước khi đăng sân.',
              'Venue owner accounts require administrator approval before listing venues.',
            )}
          />
        )}
        {error && getErrorCode(error) !== 'EMAIL_TAKEN' && (
          <Alert type="error" showIcon message={getErrorMessage(error, language)} />
        )}
        <div className="form-two-cols">
          <RHFInput control={control} name="fullName" label={tx('Họ và tên', 'Full name')} />
          <RHFInput
            control={control}
            name="phone"
            label={tx('Số điện thoại', 'Phone number')}
            autoComplete="tel"
          />
        </div>
        <RHFInput control={control} name="email" label="Email" autoComplete="email" />
        <div className="form-two-cols">
          <RHFPassword
            control={control}
            name="password"
            label={tx('Mật khẩu', 'Password')}
            autoComplete="new-password"
          />
          <RHFPassword
            control={control}
            name="confirmPassword"
            label={tx('Nhập lại mật khẩu', 'Confirm password')}
            autoComplete="new-password"
          />
        </div>
        <PasswordRequirements password={password} />
        <Button type="primary" htmlType="submit" block size="large" loading={isLoading}>
          {tx('Tạo tài khoản', 'Create account')}
        </Button>
      </Form>
    </>
  );
}
