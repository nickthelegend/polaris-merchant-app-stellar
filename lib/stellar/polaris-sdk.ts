// polaris-contracts-stellar/sdk/index.ts
// Polaris Protocol — Stellar Soroban SDK
// Used by polaris-core, polaris-merchant-app, polaris-shopping-app

import * as StellarSdk from '@stellar/stellar-sdk';

// ─── Config ───────────────────────────────────────────────────────────────────

export interface PolarisConfig {
  rpcUrl: string;
  networkPassphrase: string;
  contracts: {
    scoreManager:   string;
    creditOracle:   string;
    poolManager:    string;
    liquidityVault: string;
    loanEngine:     string;
    merchantRouter: string;
    ammPool:        string;
    insurancePool:  string;
    protocolFunds:  string;
  };
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type LoanStatus = 'Active' | 'Repaid' | 'Defaulted';
export type BillStatus = 'Pending' | 'Paid' | 'Cancelled';

export interface Loan {
  id:                 bigint;
  borrower:           string;
  merchant:           string;
  token:              string;
  principal:          bigint;
  totalRepaid:        bigint;
  installmentsTotal:  number;
  installmentsPaid:   number;
  installmentAmount:  bigint;
  createdAt:          bigint;
  dueDate:            bigint;
  status:             LoanStatus;
}

export interface Bill {
  hash:       string;
  merchant:   string;
  amount:     bigint;
  token:      string;
  status:     BillStatus;
  createdAt:  bigint;
}

export interface Merchant {
  address:        string;
  name:           string;
  active:         boolean;
  totalReceived:  bigint;
}

export interface BuyerProfile {
  creditScore:  number;
  creditLimit:  bigint;
  loans:        Loan[];
  totalOwed:    bigint;
}

// ─── SDK Class ────────────────────────────────────────────────────────────────

export class PolarisSDK {
  private server: StellarSdk.rpc.Server;
  private cfg: PolarisConfig;
  private simKey: string; // random key for read simulations

  constructor(config: PolarisConfig) {
    this.cfg = config;
    this.server = new StellarSdk.rpc.Server(config.rpcUrl, { allowHttp: false });
    this.simKey = StellarSdk.Keypair.random().publicKey();
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  private addr(a: string): StellarSdk.xdr.ScVal {
    return StellarSdk.xdr.ScVal.scvAddress(new StellarSdk.Address(a).toScAddress());
  }

  private u64(n: bigint): StellarSdk.xdr.ScVal {
    return StellarSdk.nativeToScVal(n, { type: 'u64' });
  }

  private i128(n: bigint): StellarSdk.xdr.ScVal {
    return StellarSdk.nativeToScVal(n, { type: 'i128' });
  }

  private sym(s: string): StellarSdk.xdr.ScVal {
    return StellarSdk.xdr.ScVal.scvSymbol(s);
  }

  private bytes32(hex: string): StellarSdk.xdr.ScVal {
    return StellarSdk.xdr.ScVal.scvBytes(Buffer.from(hex, 'hex'));
  }

  // Simulate a read — no signing required
  async simulate(contractId: string, method: string, args: StellarSdk.xdr.ScVal[] = []):
    Promise<StellarSdk.xdr.ScVal | undefined>
  {
    const account = new StellarSdk.Account(this.simKey, '0');
    const contract = new StellarSdk.Contract(contractId);
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: '100',
      networkPassphrase: this.cfg.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(30)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (StellarSdk.rpc.Api.isSimulationError(sim)) {
      throw new Error(`${method} simulation failed: ${JSON.stringify(sim.error)}`);
    }
    return sim.result?.retval;
  }

  // Build an unsigned transaction XDR for wallet to sign
  async buildTx(
    sourcePublicKey: string,
    contractId: string,
    method: string,
    args: StellarSdk.xdr.ScVal[] = []
  ): Promise<string> {
    const account = await this.server.getAccount(sourcePublicKey);
    const contract = new StellarSdk.Contract(contractId);
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: '1000000',
      networkPassphrase: this.cfg.networkPassphrase,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(300)
      .build();

    const sim = await this.server.simulateTransaction(tx);
    if (StellarSdk.rpc.Api.isSimulationError(sim)) {
      console.error(`Simulation Error Detail: ${JSON.stringify(sim, null, 2)}`);
      throw new Error(`${method} build failed: ${JSON.stringify(sim.error)}`);
    }
    return StellarSdk.rpc.assembleTransaction(tx, sim).build().toXDR();
  }

  // Submit a signed XDR and wait for confirmation
  async submitTx(signedXdr: string): Promise<string> {
    const tx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, this.cfg.networkPassphrase);
    const resp = await this.server.sendTransaction(tx);
    if (resp.status === 'ERROR') throw new Error(`Submit failed: ${JSON.stringify(resp)}`);

    const hash = resp.hash;
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const result = await this.server.getTransaction(hash);
      if (result.status === 'SUCCESS') return hash;
      if (result.status === 'FAILED') {
        console.error(`Tx failed Detail: ${JSON.stringify(result, null, 2)}`);
        throw new Error(`Tx failed: ${hash}`);
      }
    }
    throw new Error(`Tx timed out: ${hash}`);
  }

  // ─── READ: ScoreManager ─────────────────────────────────────────────────────

  async getCreditScore(userAddress: string): Promise<number> {
    try {
      const r = await this.simulate(this.cfg.contracts.scoreManager, 'get_score', [this.addr(userAddress)]);
      if (!r) return 500;
      // Handle both u64 and i32 return types
      try { return Number(StellarSdk.scValToNative(r)); } catch { return 500; }
    } catch { return 500; }
  }

  // ─── READ: CreditOracle ─────────────────────────────────────────────────────

  async getCreditLimit(userAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.creditOracle, 'get_credit_limit', [this.addr(userAddress)]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  // ─── READ: PoolManager ──────────────────────────────────────────────────────

  async getPoolBalance(tokenAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.poolManager, 'get_pool_balance', [this.addr(tokenAddress)]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  async getLpShares(providerAddress: string, tokenAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.poolManager, 'get_lp_shares', [
        this.addr(providerAddress), this.addr(tokenAddress)
      ]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  // ─── READ: LiquidityVault ───────────────────────────────────────────────────

  async getDeposit(userAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.liquidityVault, 'get_deposit', [this.addr(userAddress)]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  // ─── READ: LoanEngine ───────────────────────────────────────────────────────

  async getUserLoanIds(userAddress: string): Promise<bigint[]> {
    try {
      const r = await this.simulate(this.cfg.contracts.loanEngine, 'get_user_loans', [this.addr(userAddress)]);
      if (!r) return [];
      const native = StellarSdk.scValToNative(r);
      if (!Array.isArray(native)) return [];
      return native.map(n => BigInt(n));
    } catch { return []; }
  }

  async getLoan(loanId: bigint): Promise<Loan | null> {
    try {
      const r = await this.simulate(this.cfg.contracts.loanEngine, 'get_loan', [this.u64(loanId)]);
      if (!r) return null;
      const native = StellarSdk.scValToNative(r) as any;
      return {
        id:                 loanId,
        borrower:           native.borrower?.toString() ?? '',
        merchant:           native.merchant?.toString() ?? '',
        token:              native.token?.toString() ?? '',
        principal:          BigInt(native.principal ?? 0),
        totalRepaid:        BigInt(native.total_repaid ?? 0),
        installmentsTotal:  Number(native.installments_total ?? 4),
        installmentsPaid:   Number(native.installments_paid ?? 0),
        installmentAmount:  BigInt(native.installment_amount ?? 0),
        createdAt:          BigInt(native.created_at ?? 0),
        dueDate:            BigInt(native.due_date ?? 0),
        status:             this.parseLoanStatus(native.status),
      };
    } catch { return null; }
  }

  async getUserLoans(userAddress: string): Promise<Loan[]> {
    const ids = await this.getUserLoanIds(userAddress);
    const loans = await Promise.all(ids.map(id => this.getLoan(id)));
    return loans.filter((l): l is Loan => l !== null);
  }

  async getHealthFactor(loanId: bigint): Promise<number> {
    try {
      const r = await this.simulate(this.cfg.contracts.loanEngine, 'get_health_factor', [this.u64(loanId)]);
      if (!r) return 0;
      return Number(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0; }
  }

  private parseLoanStatus(s: any): LoanStatus {
    if (s === 'Repaid' || s?.Repaid !== undefined) return 'Repaid';
    if (s === 'Defaulted' || s?.Defaulted !== undefined) return 'Defaulted';
    return 'Active';
  }

  // ─── READ: MerchantRouter ───────────────────────────────────────────────────

  async getMerchant(merchantAddress: string): Promise<Merchant | null> {
    try {
      const r = await this.simulate(this.cfg.contracts.merchantRouter, 'get_merchant', [this.addr(merchantAddress)]);
      if (!r) return null;
      const native = StellarSdk.scValToNative(r) as any;
      return {
        address:       merchantAddress,
        name:          native.name?.toString() ?? '',
        active:        Boolean(native.active),
        totalReceived: BigInt(native.total_received ?? 0),
      };
    } catch { return null; }
  }

  async getBill(billHashHex: string): Promise<Bill | null> {
    try {
      const r = await this.simulate(this.cfg.contracts.merchantRouter, 'get_bill', [this.bytes32(billHashHex)]);
      if (!r) return null;
      const native = StellarSdk.scValToNative(r) as any;
      return {
        hash:      billHashHex,
        merchant:  native.merchant?.toString() ?? '',
        amount:    BigInt(native.amount ?? 0),
        token:     native.token?.toString() ?? '',
        status:    this.parseBillStatus(native.status),
        createdAt: BigInt(native.created_at ?? 0),
      };
    } catch { return null; }
  }

  private parseBillStatus(s: any): BillStatus {
    if (s === 'Paid'      || s?.Paid      !== undefined) return 'Paid';
    if (s === 'Cancelled' || s?.Cancelled !== undefined) return 'Cancelled';
    return 'Pending';
  }

  // ─── READ: AmmPool ──────────────────────────────────────────────────────────

  async getAmmReserves(): Promise<[bigint, bigint]> {
    try {
      const r = await this.simulate(this.cfg.contracts.ammPool, 'get_reserves');
      if (!r) return [0n, 0n];
      const native = StellarSdk.scValToNative(r) as any;
      if (Array.isArray(native)) return [BigInt(native[0] ?? 0), BigInt(native[1] ?? 0)];
      return [0n, 0n];
    } catch { return [0n, 0n]; }
  }

  // ─── READ: InsurancePool ────────────────────────────────────────────────────

  async getInsuranceBalance(tokenAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.insurancePool, 'get_balance', [this.addr(tokenAddress)]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  // ─── READ: ProtocolFunds ────────────────────────────────────────────────────

  async getAccumulatedFees(tokenAddress: string): Promise<bigint> {
    try {
      const r = await this.simulate(this.cfg.contracts.protocolFunds, 'get_accumulated_fees', [this.addr(tokenAddress)]);
      if (!r) return 0n;
      return BigInt(StellarSdk.scValToNative(r) ?? 0);
    } catch { return 0n; }
  }

  // ─── WRITE: Build transaction XDRs (caller signs with Freighter) ────────────

  // Buyer: pay a merchant bill via PayEase (creates a BNPL loan)
  async buildPayBillTx(buyerPublicKey: string, billHashHex: string): Promise<string> {
    return this.buildTx(buyerPublicKey, this.cfg.contracts.merchantRouter, 'pay_bill', [
      this.addr(buyerPublicKey),
      this.bytes32(billHashHex),
    ]);
  }

  // Buyer: repay one installment of an active loan
  async buildRepayInstallmentTx(buyerPublicKey: string, loanId: bigint): Promise<string> {
    return this.buildTx(buyerPublicKey, this.cfg.contracts.loanEngine, 'repay_installment', [
      this.addr(buyerPublicKey),
      this.u64(loanId),
    ]);
  }

  // Merchant: register on the protocol
  async buildRegisterMerchantTx(merchantPublicKey: string, name: string): Promise<string> {
    return this.buildTx(merchantPublicKey, this.cfg.contracts.merchantRouter, 'register_merchant', [
      this.addr(merchantPublicKey),
      this.sym(name),
    ]);
  }

  // Merchant: create a payment bill
  async buildCreateBillTx(merchantPublicKey: string, amountUnits: bigint, tokenAddress: string, salt?: Buffer | string): Promise<{ xdr: string, salt: string }> {
    const saltBuffer = salt 
      ? (typeof salt === 'string' ? Buffer.from(salt, 'hex') : salt)
      : Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(32)));
    
    const xdr = await this.buildTx(merchantPublicKey, this.cfg.contracts.merchantRouter, 'create_bill', [
      this.addr(merchantPublicKey),
      this.i128(amountUnits),
      this.addr(tokenAddress),
      StellarSdk.xdr.ScVal.scvBytes(saltBuffer),
    ]);

    return { xdr, salt: saltBuffer.toString('hex') };
  }

  // Helper to calculate bill hash off-chain
  calculateBillHash(merchantPublicKey: string, amountUnits: bigint, salt: string): string {
    const saltBuffer = Buffer.from(salt, 'hex');
    const merchantAddr = this.addr(merchantPublicKey).address().toXDR();
    const amountXdr = this.i128(amountUnits).toXDR();
    const saltXdr = StellarSdk.xdr.ScVal.scvBytes(saltBuffer).toXDR();

    // This must match the contract logic: sha256(merchant + amount + salt)
    // Wait, contract logic was:
    // bytes.append(&merchant.clone().to_xdr(&env));
    // bytes.append(&amount.to_xdr(&env));
    // bytes.append(&salt.to_xdr(&env));
    // That means we need the RAW XDR bytes of each ScVal.
    
    const combined = Buffer.concat([
      merchantAddr,
      amountXdr,
      saltXdr,
    ]);

    return crypto.createHash('sha256').update(combined).digest('hex');
  }

  // LP: add liquidity to pool
  async buildAddLiquidityTx(providerPublicKey: string, tokenAddress: string, amountUnits: bigint): Promise<string> {
    return this.buildTx(providerPublicKey, this.cfg.contracts.poolManager, 'add_liquidity', [
      this.addr(providerPublicKey),
      this.addr(tokenAddress),
      this.i128(amountUnits),
    ]);
  }

  // LP: remove liquidity from pool
  async buildRemoveLiquidityTx(providerPublicKey: string, tokenAddress: string, shares: bigint): Promise<string> {
    return this.buildTx(providerPublicKey, this.cfg.contracts.poolManager, 'remove_liquidity', [
      this.addr(providerPublicKey),
      this.addr(tokenAddress),
      this.i128(shares),
    ]);
  }

  // LP: deposit to vault
  async buildDepositToVaultTx(depositorPublicKey: string, amountUnits: bigint): Promise<string> {
    return this.buildTx(depositorPublicKey, this.cfg.contracts.liquidityVault, 'deposit', [
      this.addr(depositorPublicKey),
      this.i128(amountUnits),
    ]);
  }

  // AMM: swap token A for token B
  async buildSwapAForBTx(userPublicKey: string, amountIn: bigint, minOut: bigint): Promise<string> {
    return this.buildTx(userPublicKey, this.cfg.contracts.ammPool, 'swap_a_for_b', [
      this.addr(userPublicKey),
      this.i128(amountIn),
      this.i128(minOut),
    ]);
  }

  // ─── Composite helpers ──────────────────────────────────────────────────────

  async getBuyerProfile(userAddress: string): Promise<BuyerProfile> {
    const [creditScore, creditLimit, loans] = await Promise.all([
      this.getCreditScore(userAddress),
      this.getCreditLimit(userAddress),
      this.getUserLoans(userAddress),
    ]);
    const activeLoans = loans.filter(l => l.status === 'Active');
    const totalOwed = activeLoans.reduce((s, l) => s + (l.principal - l.totalRepaid), 0n);
    return { creditScore, creditLimit, loans, totalOwed };
  }

  // ─── Server access ──────────────────────────────────────────────────────────

  getServer(): StellarSdk.rpc.Server {
    return this.server;
  }
}

// ─── Convenience factory (reads from env) ─────────────────────────────────────

export function createPolarisSDK(): PolarisSDK {
  const cfg: PolarisConfig = {
    rpcUrl:            process.env.NEXT_PUBLIC_STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org',
    networkPassphrase: process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE || 'Test SDF Network ; September 2015',
    contracts: {
      scoreManager:   process.env.NEXT_PUBLIC_SCORE_MANAGER!,
      creditOracle:   process.env.NEXT_PUBLIC_CREDIT_ORACLE!,
      poolManager:    process.env.NEXT_PUBLIC_POOL_MANAGER!,
      liquidityVault: process.env.NEXT_PUBLIC_LIQUIDITY_VAULT!,
      loanEngine:     process.env.NEXT_PUBLIC_LOAN_ENGINE!,
      merchantRouter: process.env.NEXT_PUBLIC_MERCHANT_ROUTER!,
      ammPool:        process.env.NEXT_PUBLIC_AMM_POOL!,
      insurancePool:  process.env.NEXT_PUBLIC_INSURANCE_POOL!,
      protocolFunds:  process.env.NEXT_PUBLIC_PROTOCOL_FUNDS!,
    },
  };
  return new PolarisSDK(cfg);
}

// ─── USDC helpers ─────────────────────────────────────────────────────────────

export const USDC_DECIMALS = 7;
export const ONE_USDC      = 10_000_000n;

export function usdcToDisplay(units: bigint): string {
  return (Number(units) / Number(ONE_USDC)).toFixed(2);
}

export function displayToUsdc(amount: string): bigint {
  return BigInt(Math.round(parseFloat(amount) * Number(ONE_USDC)));
}
