import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidVersion } from '../utils/version.util';

/**
 * 固件版本号格式校验
 *
 * 与升级判定共用 version.util 的解析规则，避免出现「入库成功但升级判定失效」：
 * 版本号无法解析时 compareVersion 恒返回 0，会被判定为「无可升级版本」，
 * 设备将永久卡在无法升级的状态，因此必须在入参层就拦掉。
 */
@ValidatorConstraint({ name: 'firmwareVersion', async: false })
export class FirmwareVersionConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidVersion(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} 必须为语义化版本号（如 1.3.0、v1.3.0、1.3.0-beta）`;
  }
}

/** 校验固件版本号格式的装饰器，用于设备上报与升级进度上报入参 */
export function IsFirmwareVersion(
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return function (object: object, propertyName: string | symbol): void {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName as string,
      options: validationOptions,
      constraints: [],
      validator: FirmwareVersionConstraint,
    });
  };
}
