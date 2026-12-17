import { requireSession } from '@/lib/dal';
import { PatientEditorProvider } from './patient-editor';

export default async function PatientsLayout({ children }: LayoutProps<'/patients'>) {
  const session = await requireSession();
  return <PatientEditorProvider role={session.role}>{children}</PatientEditorProvider>;
}
