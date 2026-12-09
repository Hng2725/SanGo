import { CheckCircleOutlined, MinusCircleOutlined } from '@ant-design/icons';
import { useLanguage } from '@/common/contexts/LanguageContext';

interface PasswordRequirementsProps {
  password?: string;
  className?: string;
}

export function PasswordRequirements({ password = '', className }: PasswordRequirementsProps) {
  const { tx } = useLanguage();
  const hints = [
    { label: tx('Ít nhất 8 ký tự', 'At least 8 characters'), valid: password.length >= 8 },
    {
      label: tx('Chữ hoa và chữ thường', 'Uppercase and lowercase letters'),
      valid: /[A-Z]/.test(password) && /[a-z]/.test(password),
    },
    { label: tx('Có chữ số', 'Includes a number'), valid: /\d/.test(password) },
  ];

  return (
    <ul className={['password-hints', className].filter(Boolean).join(' ')}>
      {hints.map((hint) => (
        <li key={hint.label} className={hint.valid ? 'valid' : ''}>
          {hint.valid ? <CheckCircleOutlined /> : <MinusCircleOutlined />}
          {hint.label}
        </li>
      ))}
    </ul>
  );
}
