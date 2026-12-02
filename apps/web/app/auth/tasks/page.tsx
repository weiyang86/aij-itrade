import {AdminShell} from '../../components/admin-shell';
import {AdminRuntimeOperations} from '../../components/admin-runtime-operations';
export default function Page(){return <AdminShell permission="admin.runtime.read"><AdminRuntimeOperations/></AdminShell>;}
