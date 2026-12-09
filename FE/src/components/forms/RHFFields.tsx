import { Controller, type Control, type FieldValues, type Path } from 'react-hook-form';
import { Form, Input, Select } from 'antd';
import type { ReactNode } from 'react';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { translateValidationMessage } from '@/common/i18n/validation';
interface FieldProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  id?: string;
  label: string;
  placeholder?: string;
  autoComplete?: string;
  prefix?: ReactNode;
}
export function RHFInput<T extends FieldValues>({
  control,
  name,
  id,
  label,
  placeholder,
  autoComplete,
  prefix,
  required,
}: FieldProps<T> & { required?: boolean }) {
  const { language } = useLanguage();
  const fieldId = id ?? name;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Form.Item
          label={label}
          htmlFor={fieldId}
          required={required}
          validateStatus={fieldState.error ? 'error' : ''}
          help={translateValidationMessage(fieldState.error?.message, language)}
        >
          <Input
            {...field}
            id={fieldId}
            aria-required={required}
            value={field.value ?? ''}
            size="large"
            placeholder={placeholder}
            autoComplete={autoComplete}
            prefix={prefix}
          />
        </Form.Item>
      )}
    />
  );
}
export function RHFPassword<T extends FieldValues>({
  control,
  name,
  id,
  label,
  placeholder,
  autoComplete,
  prefix,
}: FieldProps<T>) {
  const { language } = useLanguage();
  const fieldId = id ?? name;
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Form.Item
          label={label}
          htmlFor={fieldId}
          validateStatus={fieldState.error ? 'error' : ''}
          help={translateValidationMessage(fieldState.error?.message, language)}
        >
          <Input.Password
            {...field}
            id={fieldId}
            value={field.value ?? ''}
            size="large"
            placeholder={placeholder}
            autoComplete={autoComplete}
            prefix={prefix}
          />
        </Form.Item>
      )}
    />
  );
}
export function RHFTextArea<T extends FieldValues>({
  control,
  name,
  label,
  placeholder,
}: FieldProps<T>) {
  const { language } = useLanguage();
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Form.Item
          label={label}
          htmlFor={name}
          validateStatus={fieldState.error ? 'error' : ''}
          help={translateValidationMessage(fieldState.error?.message, language)}
        >
          <Input.TextArea
            {...field}
            id={name}
            value={field.value ?? ''}
            placeholder={placeholder}
            rows={3}
          />
        </Form.Item>
      )}
    />
  );
}
interface SelectFieldProps<T extends FieldValues> extends FieldProps<T> {
  options: { label: string; value: string }[];
}
export function RHFSelect<T extends FieldValues>({
  control,
  name,
  label,
  options,
}: SelectFieldProps<T>) {
  const { language } = useLanguage();
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Form.Item
          label={label}
          htmlFor={name}
          validateStatus={fieldState.error ? 'error' : ''}
          help={translateValidationMessage(fieldState.error?.message, language)}
        >
          <Select {...field} id={name} options={options} />
        </Form.Item>
      )}
    />
  );
}
