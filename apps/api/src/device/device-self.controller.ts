import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  Device,
  DeviceUpgradeCheckVo,
  DeviceUpgradeTask,
} from '@dw/shared';
import type { Device as DeviceRow } from '@prisma/client';
import { CurrentDevice } from './current-device.decorator';
import { DeviceAuthGuard } from './device-auth.guard';
import { DeviceUpgradeService } from './device-upgrade.service';
import { DeviceService } from './device.service';
import { ReportDeviceDto } from './dto/report-device.dto';
import { ReportUpgradeProgressDto } from './dto/report-upgrade-progress.dto';

/**
 * 设备端自服务接口
 *
 * 与用户侧 /devices/* 的区别：鉴权用设备凭证（SN + token）而非用户 JWT，
 * 设备无需持有用户 token 即可上报自身状态与升级进度。
 * 路径以 device 单数开头，与用户侧 devices 区分。
 */
@ApiTags('device-self')
@ApiHeader({ name: 'X-Device-SN', description: '硬件序列号', required: true })
@ApiHeader({
  name: 'X-Device-Token',
  description: '设备上报凭证，由 POST devices/:id/credentials 签发',
  required: true,
})
@UseGuards(DeviceAuthGuard)
@Controller('device')
export class DeviceSelfController {
  constructor(
    private readonly deviceService: DeviceService,
    private readonly upgradeService: DeviceUpgradeService,
  ) {}

  @Patch('report')
  @ApiOperation({ summary: '设备端上报自身状态（电量/固件/在线状态）' })
  report(
    @CurrentDevice() device: DeviceRow,
    @Body() dto: ReportDeviceDto,
  ): Promise<Device> {
    return this.deviceService.reportForDevice(device, dto);
  }

  @Get('upgrade')
  @ApiOperation({
    summary: '设备端查询可升级固件（含下载地址与当前升级状态）',
  })
  checkUpgrade(
    @CurrentDevice() device: DeviceRow,
  ): Promise<DeviceUpgradeCheckVo> {
    return this.upgradeService.checkUpgradeForDevice(device);
  }

  @Patch('upgrade/progress')
  @ApiOperation({ summary: '设备端上报升级进度（下载/刷写/成功/失败）' })
  reportUpgradeProgress(
    @CurrentDevice() device: DeviceRow,
    @Body() dto: ReportUpgradeProgressDto,
  ): Promise<DeviceUpgradeTask> {
    return this.upgradeService.reportProgressForDevice(device, dto);
  }

  @Get('upgrade/tasks')
  @ApiOperation({ summary: '设备端查询自身升级任务历史（最近 20 条）' })
  listUpgradeTasks(
    @CurrentDevice() device: DeviceRow,
  ): Promise<DeviceUpgradeTask[]> {
    return this.upgradeService.listTasksForDevice(device);
  }
}
