import { Tag } from 'antd';
import type { UserDto } from '@sango/shared';
import { useLanguage } from '@/common/contexts/LanguageContext';
import { getRoleLabel } from '@/common/i18n/labels';

interface UserRoleTagProps {
  role: UserDto['role'];
}

export function UserRoleTag({ role }: UserRoleTagProps) {
  const { language } = useLanguage();
  return (
    <Tag className={`user-role-tag user-role-${role.toLowerCase()}`}>
      {getRoleLabel(role, language)}
    </Tag>
  );
}
