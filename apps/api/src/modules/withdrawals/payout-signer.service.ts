import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import {
  Contract,
  JsonRpcProvider,
  Wallet,
  formatEther,
  formatUnits,
  getAddress,
  parseUnits,
} from 'ethers';

const DEFAULT_USDT_BSC = '0x55d398326f99059fF775485246999027B3197955';
const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
];
const FALLBACK_RPC_URLS = [
  'https://bsc-dataseed.binance.org',
  'https://bsc-dataseed1.defibit.io',
  'https://bsc-dataseed1.ninicoin.io',
  'https://bsc-rpc.publicnode.com',
];

/**
 * Server-side payout hot wallet signer (Phase 2 auto payouts).
 *
 * The private key lives ONLY in the server environment
 * (PAYOUT_HOT_WALLET_PRIVATE_KEY) and is never logged or returned.
 * Sends are serialized through an in-process queue so nonce assignment
 * cannot collide on this (single-instance) deployment. Callers must
 * persist the returned txHash immediately and treat already-broadcast
 * payouts as resume-from-receipt, never re-send.
 */
@Injectable()
export class PayoutHotWalletSigner {
  private readonly logger = new Logger(PayoutHotWalletSigner.name);
  private walletCache?: Wallet;
  private sendChain: Promise<unknown> = Promise.resolve();

  private getPrivateKey(): string {
    const raw = process.env.PAYOUT_HOT_WALLET_PRIVATE_KEY?.trim();
    if (!raw) {
      throw new BadRequestException('Payout hot wallet is not configured.');
    }
    return raw.startsWith('0x') ? raw : `0x${raw}`;
  }

  private getProvider(): JsonRpcProvider {
    const primary = process.env.BSC_RPC_URL?.trim() || FALLBACK_RPC_URLS[0];
    return new JsonRpcProvider(primary, 56, { staticNetwork: true });
  }

  private getWallet(): Wallet {
    if (this.walletCache) return this.walletCache;
    const wallet = new Wallet(this.getPrivateKey(), this.getProvider());
    const expected = process.env.PAYOUT_HOT_WALLET_ADDRESS?.trim();
    if (expected && getAddress(expected) !== wallet.address) {
      throw new BadRequestException(
        'PAYOUT_HOT_WALLET_ADDRESS does not match the configured private key.',
      );
    }
    this.walletCache = wallet;
    return wallet;
  }

  getAddress(): string {
    return this.getWallet().address;
  }

  private usdtContract(runner?: Wallet): Contract {
    const address = getAddress(
      process.env.USDT_CONTRACT_ADDRESS?.trim() || DEFAULT_USDT_BSC,
    );
    return new Contract(address, ERC20_ABI, runner ?? this.getWallet().provider);
  }

  async getBalances(): Promise<{ address: string; usdt: string; bnb: string }> {
    const wallet = this.getWallet();
    const provider = wallet.provider!;
    const usdt = this.usdtContract(provider as unknown as Wallet);
    const [usdtRaw, bnbWei] = await Promise.all([
      usdt.balanceOf(wallet.address) as Promise<bigint>,
      provider.getBalance(wallet.address),
    ]);
    return {
      address: wallet.address,
      usdt: formatUnits(usdtRaw, 18),
      bnb: formatEther(bnbWei),
    };
  }

  sendUsdtPayout(params: {
    toAddress: string;
    amountUsdt: string;
  }): Promise<{ txHash: string; fromAddress: string }> {
    const run = () => this.doSend(params);
    const result = this.sendChain.then(run, run);
    this.sendChain = result.catch(() => undefined);
    return result;
  }

  private async doSend(params: {
    toAddress: string;
    amountUsdt: string;
  }): Promise<{ txHash: string; fromAddress: string }> {
    const wallet = this.getWallet();
    let to: string;
    try {
      to = getAddress(params.toAddress);
    } catch {
      throw new BadRequestException(`Invalid payout address: ${params.toAddress}`);
    }
    const usdt = this.usdtContract(wallet);
    const amountUnits = parseUnits(params.amountUsdt, 18);
    const gasEstimate = await (usdt.transfer.estimateGas(to, amountUnits) as Promise<bigint>).catch(
      () => 100_000n,
    );
    const overrides: {
      gasLimit: bigint;
      gasPrice?: bigint;
      maxFeePerGas?: bigint | null;
      maxPriorityFeePerGas?: bigint | null;
    } = { gasLimit: (gasEstimate * 120n) / 100n + 10_000n };
    const feeData = await wallet.provider!.getFeeData();
    if (feeData.maxFeePerGas && feeData.maxPriorityFeePerGas) {
      overrides.maxFeePerGas = feeData.maxFeePerGas;
      overrides.maxPriorityFeePerGas = feeData.maxPriorityFeePerGas;
    } else if (feeData.gasPrice) {
      overrides.gasPrice = feeData.gasPrice;
    }
    const tx = await usdt.transfer(to, amountUnits, overrides);
    this.logger.log(`Hot wallet payout broadcast ${tx.hash} to ${to} (${params.amountUsdt} USDT)`);
    return { txHash: tx.hash, fromAddress: wallet.address };
  }
}
