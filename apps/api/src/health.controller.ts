import { Controller, Get } from "@nestjs/common";

@Controller("health")
export class HealthController {
  @Get()
  health() {
    return {
      status: "ok",
      service: "aij-foundation-api",
      scope: "process",
      time: new Date().toISOString(),
      enabledPlugins: [],
      database: "not-configured"
    };
  }
}
