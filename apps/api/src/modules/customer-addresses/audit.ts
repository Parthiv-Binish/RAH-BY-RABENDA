export type CustomerAddressAuditInput = {
  addressType: 'HOME' | 'WORK' | 'OTHER';
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
};

export function customerAddressAuditMetadata(input: CustomerAddressAuditInput) {
  return {
    addressType: input.addressType,
    isDefaultShipping: input.isDefaultShipping,
    isDefaultBilling: input.isDefaultBilling,
  };
}

export function customerAddressDeactivationAuditMetadata() {
  return {
    status: 'INACTIVE' as const,
    isDefaultShipping: false,
    isDefaultBilling: false,
  };
}
