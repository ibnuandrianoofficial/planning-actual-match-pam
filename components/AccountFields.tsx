import { Input,Label,Select } from "./ui";
import PasswordInput from "./PasswordInput";
import { useId } from "react";
export function Field({name,label,type="text",required=true,value,autoComplete,maxLength}:{name:string;label:string;type?:string;required?:boolean;value?:string;autoComplete?:string;maxLength?:number}) {
  const id = useId();
  const props = { id, name, type, required, defaultValue: value, autoComplete, maxLength };
  return <div><Label htmlFor={id}>{label}</Label>{type === "password" ? <PasswordInput {...props}/> : <Input {...props}/>}</div>;
}
export function ProfileFields({user}:{user?:{name:string;email:string;department:string;nik?:string;employeeNumber?:string}}){
  return <>
    <Field name="name" label="Nama" value={user?.name}/>
    <Field name="employeeNumber" label="Nomor Induk Karyawan (NIK)" value={user?.employeeNumber || user?.nik} required={false}/>
    <Field name="department" label="Bagian" value={user?.department}/>
    <Field name="email" label="Email" type="email" value={user?.email}/>
  </>;
}
export function RoleField({value="SCANNER"}:{value?:string}) {
  return <Label>Hak akses<Select name="role" defaultValue={value}><option value="SCANNER">Scanner</option><option value="SUPERVISOR">Supervisor</option><option value="ADMIN">Admin</option></Select></Label>;
}
