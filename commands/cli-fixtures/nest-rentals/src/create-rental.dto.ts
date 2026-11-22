import { IsInt, IsString, Min } from 'class-validator';

export class CreateRentalDto {
  @IsString() bike!: string;
  @IsInt() @Min(1) minutes!: number;
}
