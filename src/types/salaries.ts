import { Database } from './database';
import type { AllocationCreateInput, AllocationUpdateInput } from '@/lib/validation/allocation';
import type { SalaryCreateInput, SalaryUpdateInput } from '@/lib/validation/salary';
import type { CreatedSalary } from '@/lib/actions/salaries';
import type { SalaryDeleteResult, SalaryPayment } from '@/lib/utils/salaryPay';
import type { WalletWithBalance } from '@/lib/utils/wallets';

// Salary types
export type Salary = Database['public']['Tables']['salaries']['Row'];

// Salary Allocation types
export type SalaryAllocation = Database['public']['Tables']['salary_allocations']['Row'];
type SalaryAllocationInsert = AllocationCreateInput;
export type SalaryAllocationUpdate = AllocationUpdateInput;

// Form types
/** What the salary form submits (strings as typed; SalariesClient converts them). */
export interface SalaryFormValues {
  salary_name: string;
  base_salary: string;
  currency: 'USD' | 'LBP';
  company_name?: string;
  /** NEW_WALLET, an existing wallet id, or '' (keep as is, edit only) */
  paid_into: string;
  pay_day: string;
  already_received: boolean;
  first_payment_date: string;
  first_payment_amount: string;
}

export interface AllocationFormValues {
  category: string;
  /** The spending category (null: plan line such as Savings) */
  category_id?: string | null;
  percentage?: number;
}

export interface SalariesContextType {
  salaries: Salary[];
  salaryAllocations: SalaryAllocation[];
  selectedSalaryId: string | null;
  setSelectedSalaryId: (id: string | null) => void;
  selectedSalary: Salary | null;
  currentAllocations: SalaryAllocation[];
  initializeSalaries: (salaries: Salary[], allocations: SalaryAllocation[]) => void;
  createSalary: (data: SalaryCreateInput) => Promise<CreatedSalary>;
  updateSalary: (id: string, data: SalaryUpdateInput) => Promise<Salary>;
  /** Recorded payments of every salary, newest first */
  payments: SalaryPayment[];
  wallets: WalletWithBalance[];
  handleRecordPayment: (salary: Salary) => void;
  deleteSalary: (id: string) => Promise<SalaryDeleteResult>;
  createSalaryAllocation: (data: SalaryAllocationInsert) => Promise<SalaryAllocation>;
  deleteSalaryAllocation: (id: string) => Promise<void>;
  handleUpdateAllocation: (id: string, data: SalaryAllocationUpdate) => Promise<boolean>;
  handleDeleteAllocationClick: (id: string) => void;
  handleAddNewSalary: () => void;
  handleEditSalary: (salary: Salary) => void;
  handleDeleteSalaryClick: () => void;
  handleAddAllocation: (allocation: AllocationFormValues) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
}
