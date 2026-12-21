import "dotenv/config";
import { app } from "./app";

const port = Number(process.env.PORT || 4000);
app.listen(port, () => {
  console.log(`SmartTech Assist API listening on http://localhost:${port}`);
  console.log(`Swagger UI: http://localhost:${port}/api/docs`);
});
