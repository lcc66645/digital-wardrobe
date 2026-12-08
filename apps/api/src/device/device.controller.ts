import {
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  Device,
  DeviceCredentialVo,
  DeviceUpgradeCheckVo,
  DeviceUpgradeTask,
} from '@dw/shared';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import type { RequestUser } from '../auth/jwt.strategy';
import { DeviceUpgradeService } from './device-upgrade.service';
import { DeviceService } from './device.service';
import { BindDeviceDto } from './dto/bind-device.dto';
import { ReportDeviceDto } from './dto/report-device.dto';
import { ReportUpgradeProgressDto } from './dto/report-upgrade-progress.dto';
import { StartUpgradeDto } from './dto/start-upgrade.dto';

@ApiTags('device')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class DeviceController {
  constructor(
    private readonly deviceService: DeviceService,
    private readonly upgradeService: DeviceUpgradeService,
  ) {}

  @Post('devices/bind')
  @ApiOperation({ summary: '绑定设备（按 SN 配对，幂等）' })
  bind(
    @CurrentUser() current: RequestUser,
    @Body() dto: BindDeviceDto,
  ): Promise<Device> {
    return this.deviceService.bind(current.userId, dto);
  }

  // 注意：静态路由 me 必须声明在参数路由 :id 之前，否则会被当作 id 匹配
  @Get('devices/me')
  @ApiOperation({ summary: '我绑定的设备列表' })
  listMine(@CurrentUser() current: RequestUser): Promise<Device[]> {
    return this.deviceService.listMine(current.userId);
  }

  @Get('devices/:id')
  @ApiOperation({ summary: '设备详情（校验归属）' })
  detail(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<Device> {
    return this.deviceService.detail(current.userId, id);
  }

  @Patch('devices/:id/report')
  @ApiOperation({ summary: '设备状态上报（电量/固件/在线状态）' })
  report(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
    @Body() dto: ReportDeviceDto,
  ): Promise<Device> {
    return this.deviceService.report(current.userId, id, dto);
  }

  @Delete('devices/:id')
  @ApiOperation({
    summary: '解绑设备（userId 置空、置为离线、清空设备凭证并终止进行中的升级）',
  })
  unbind(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<Device> {
    return this.deviceService.unbind(current.userId, id);
  }

  @Post('devices/:id/credentials')
  @ApiOperation({
    summary: '签发/轮换设备端上报凭证（明文仅本次返回，重复调用旧凭证失效）',
  })
  issueCredentials(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<DeviceCredentialVo> {
    return this.deviceService.issueDeviceToken(current.userId, id);
  }

  @Delete('devices/:id/credentials')
  @ApiOperation({
    summary: '吊销设备端上报凭证（幂等，吊销后设备端上报一律 401）',
  })
  revokeCredentials(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<Device> {
    return this.deviceService.revokeDeviceToken(current.userId, id);
  }

  // ---------------- OTA 固件升级 ----------------

  @Get('devices/:id/upgrade')
  @ApiOperation({ summary: '检查设备可升级固件版本' })
  checkUpgrade(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<DeviceUpgradeCheckVo> {
    return this.upgradeService.checkUpgrade(current.userId, id);
  }

  @Post('devices/:id/upgrade')
  @ApiOperation({ summary: '发起 OTA 升级（生成升级任务）' })
  startUpgrade(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
    @Body() dto: StartUpgradeDto,
  ): Promise<DeviceUpgradeTask> {
    return this.upgradeService.startUpgrade(current.userId, id, dto);
  }

  @Patch('devices/:id/upgrade/progress')
  @ApiOperation({ summary: '设备端上报升级进度（下载/刷写/成功/失败）' })
  reportUpgradeProgress(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
    @Body() dto: ReportUpgradeProgressDto,
  ): Promise<DeviceUpgradeTask> {
    return this.upgradeService.reportProgress(current.userId, id, dto);
  }

  @Get('devices/:id/upgrade/tasks')
  @ApiOperation({ summary: '设备升级任务历史（最近 20 条）' })
  listUpgradeTasks(
    @CurrentUser() current: RequestUser,
    @Param('id') id: string,
  ): Promise<DeviceUpgradeTask[]> {
    return this.upgradeService.listTasks(current.userId, id);
  }
}
